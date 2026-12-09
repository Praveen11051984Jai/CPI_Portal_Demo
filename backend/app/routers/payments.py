from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.audit import log_audit, push_notification
from app.auth import assert_owned_access, get_current_user, is_agent_user, require_roles
from app.database import get_db
from app.models import Booking, BookingPassenger, PaymentRequest, PaymentSheet, User
from app.pricing import recompute_sheet_totals
from app.schemas import PaymentRequestCreate, PaymentRequestOut, PostPaymentPayload, RejectPaymentRequest
from app.storage import save_uploaded_file

router = APIRouter(prefix="/api/payments", tags=["payments"])


@router.get("/requests", response_model=List[PaymentRequestOut])
def list_payment_requests(
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(PaymentRequest)
    if is_agent_user(current_user):
        query = query.filter(
            (PaymentRequest.owner_agent == current_user.username)
            | (PaymentRequest.created_by_user_id == current_user.id)
        )
    if status and status != "all":
        query = query.filter(PaymentRequest.status == status)
    return query.order_by(PaymentRequest.created_at.desc()).all()


@router.get("/finance-overview")
def get_finance_tax_remittance_overview(
    current_user: User = Depends(require_roles(["Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Approved & Completed sheets/bookings with GOVT TAXES, NCF, TTL RMT TO PC-LA, GSA REV, and ROE PHP."""
    approved_reqs = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.status.in_(["Approved · To Post", "Completed"]))
        .order_by(PaymentRequest.created_at.desc())
        .all()
    )
    sheet_ids = []
    req_by_sheet: dict[str, list[PaymentRequest]] = {}
    for r in approved_reqs:
        if r.sheet_id not in req_by_sheet:
            req_by_sheet[r.sheet_id] = []
            sheet_ids.append(r.sheet_id)

    items = []
    for sid in sheet_ids:
        sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sid).first()
        if not sheet:
            continue
        pax_rows = db.query(BookingPassenger).filter(BookingPassenger.sheet_id == sid).all()
        govt_taxes = round(sum(p.govt_taxes for p in pax_rows), 2)
        ncf_port = round(sum(p.port_expenses for p in pax_rows), 2)
        roe = float(sheet.roe or 55.0)
        gsa_php = round(sheet.gsa_rev_usd * roe, 2)
        reqs = req_by_sheet[sid]
        to_post_count = sum(1 for x in reqs if x.status == "Approved · To Post")
        completed_count = sum(1 for x in reqs if x.status == "Completed")
        approved_codes = sorted({x.booking_code for x in reqs})
        items.append({
            "sheet_id": sheet.id,
            "sheet_name": sheet.name,
            "voyage": sheet.voyage,
            "ship": sheet.ship,
            "sailing_date": sheet.sailing_date,
            "owner_agent": sheet.owner_agent or "—",
            "booking_codes": approved_codes,
            "pax": sheet.pax,
            "total_due": sheet.total_due,
            "paid": sheet.paid,
            "balance": sheet.balance,
            "govt_taxes": govt_taxes,
            "port_expenses": ncf_port,
            "ttl_rmt_to_pcla": sheet.ttl_rmt_to_pcla,
            "gsa_rev_usd": sheet.gsa_rev_usd,
            "roe": roe,
            "gsa_rev_php": gsa_php,
            "to_post_count": to_post_count,
            "completed_count": completed_count,
        })

    return {
        "sheets": items,
        "totals": {
            "govt_taxes": round(sum(i["govt_taxes"] for i in items), 2),
            "port_expenses": round(sum(i["port_expenses"] for i in items), 2),
            "ttl_rmt_to_pcla": round(sum(i["ttl_rmt_to_pcla"] for i in items), 2),
            "gsa_rev_usd": round(sum(i["gsa_rev_usd"] for i in items), 2),
            "gsa_rev_php": round(sum(i["gsa_rev_php"] for i in items), 2),
        },
    }


def _create_request_record(
    db: Session,
    current_user: User,
    booking_code: str,
    req_type: str,
    mode: str,
    column: str,
    amount_usd: float,
    notes: str,
    amount_scope: str = "Per Booking",
    passenger_id: Optional[int] = None,
    is_refund: bool = False,
    proof_url: Optional[str] = None,
) -> PaymentRequest:
    booking = db.query(Booking).filter(Booking.code == booking_code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")
    if booking.cancelled and not is_refund and req_type != "Refund":
        raise HTTPException(status_code=400, detail="Cancelled bookings only accept Refund requests")
    if amount_usd <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    # Support standard payment type names cleanly
    norm_type = req_type.strip()
    if norm_type == "Final":
        norm_type = "Final Payment"
    elif norm_type == "Additional":
        norm_type = "Additional Payment"

    existing_count = db.query(PaymentRequest).count()
    req_id = f"PR-2026-{existing_count + 1:03d}"
    while db.query(PaymentRequest).filter(PaymentRequest.id == req_id).first():
        existing_count += 1
        req_id = f"PR-2026-{existing_count + 1:03d}"

    refund_flag = is_refund or req_type == "Refund"
    pr = PaymentRequest(
        id=req_id,
        booking_code=booking.code,
        sheet_id=booking.sheet_id,
        sheet_name=booking.sheet_name,
        type=norm_type,
        mode=mode,
        column=column,
        amount_scope=amount_scope,
        passenger_id=passenger_id,
        is_refund=refund_flag,
        amount_usd=round(amount_usd, 2),
        date=datetime.now().strftime("%Y-%m-%d"),
        submitted_by=current_user.name,
        status="Pending",
        notes=notes.strip(),
        reject_reason="",
        proof_url=proof_url,
        owner_agent=booking.owner_agent or current_user.username,
        created_by_user_id=booking.created_by_user_id or current_user.id,
    )
    db.add(pr)
    label = f"Refund {req_id} (-${amount_usd:,.2f})" if refund_flag else f"New Request {req_id} (${amount_usd:,.2f})"
    push_notification(
        db,
        category="Payments",
        title=label,
        message=f"Submitted for {booking.code} ({amount_scope}) awaiting approval.",
        action_label="Review Approval",
        action_type="tab",
        action_target="approvals",
    )
    log_audit(
        db,
        current_user.name,
        "Payment",
        "Refund Submitted" if refund_flag else "Request Submitted",
        f"Created {req_id} (${amount_usd:,.2f}, {mode}, {amount_scope}) for {booking.code}",
    )
    db.commit()
    db.refresh(pr)
    return pr


@router.post("/requests", response_model=PaymentRequestOut)
def create_payment_request(
    payload: PaymentRequestCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    return _create_request_record(
        db,
        current_user,
        payload.booking_code,
        payload.type,
        payload.mode,
        payload.column,
        payload.amount_usd,
        payload.notes,
        amount_scope=payload.amount_scope,
        passenger_id=payload.passenger_id,
        is_refund=payload.is_refund,
    )


@router.post("/requests/with-proof", response_model=PaymentRequestOut)
async def create_payment_request_with_proof(
    booking_code: str = Form(...),
    type: str = Form(...),
    mode: str = Form(...),
    column: str = Form(...),
    amount_usd: float = Form(...),
    amount_scope: str = Form("Per Booking"),
    passenger_id: Optional[int] = Form(None),
    is_refund: bool = Form(False),
    notes: str = Form(""),
    proof: Optional[UploadFile] = File(None),
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    proof_url = None
    if proof is not None and proof.filename:
        proof_url, _ = await save_uploaded_file(proof, subfolder="payment_proofs")
    return _create_request_record(
        db,
        current_user,
        booking_code,
        type,
        mode,
        column,
        amount_usd,
        notes,
        amount_scope=amount_scope,
        passenger_id=passenger_id,
        is_refund=is_refund,
        proof_url=proof_url,
    )


@router.post("/requests/{req_id}/approve", response_model=PaymentRequestOut)
def approve_payment_request(
    req_id: str,
    current_user: User = Depends(require_roles(["Approver"])),
    db: Session = Depends(get_db),
):
    pr = db.query(PaymentRequest).filter(PaymentRequest.id == req_id).first()
    if not pr:
        raise HTTPException(status_code=404, detail="Payment request not found")
    if pr.status != "Pending":
        raise HTTPException(status_code=400, detail=f"Request is already '{pr.status}'")

    pr.status = "Approved · To Post"
    pr.approved_by = current_user.name
    booking = db.query(Booking).filter(Booking.code == pr.booking_code).first()
    if booking and not booking.cancelled and booking.status not in ("Fully Paid", "Approved"):
        booking.status = "Approved"
    push_notification(
        db,
        category="Payments",
        title=f"{pr.id} Approved — Ready to Post",
        message=f"${pr.amount_usd:,.2f} for {pr.booking_code} moved to Finance.",
        action_label="Open Finance",
        action_type="tab",
        action_target="finance",
    )
    log_audit(
        db,
        current_user.name,
        "Approval",
        "Request Approved",
        f"Approved {pr.id} (${pr.amount_usd:,.2f})",
    )
    db.commit()
    db.refresh(pr)
    return pr


@router.post("/requests/{req_id}/reject", response_model=PaymentRequestOut)
def reject_payment_request(
    req_id: str,
    payload: RejectPaymentRequest,
    current_user: User = Depends(require_roles(["Approver"])),
    db: Session = Depends(get_db),
):
    pr = db.query(PaymentRequest).filter(PaymentRequest.id == req_id).first()
    if not pr:
        raise HTTPException(status_code=404, detail="Payment request not found")
    if pr.status != "Pending":
        raise HTTPException(status_code=400, detail=f"Request is already '{pr.status}'")

    pr.status = "Rejected"
    pr.reject_reason = payload.reason.strip()
    pr.approved_by = current_user.name
    log_audit(
        db,
        current_user.name,
        "Approval",
        "Request Rejected",
        f"Rejected {pr.id}: {pr.reject_reason}",
    )
    db.commit()
    db.refresh(pr)
    return pr


@router.post("/requests/{req_id}/post", response_model=PaymentRequestOut)
def post_payment(
    req_id: str,
    payload: Optional[PostPaymentPayload] = None,
    current_user: User = Depends(require_roles(["Finance"])),
    db: Session = Depends(get_db),
):
    """Atomically post an approved payment (or negative refund) with OR# and Payment Date."""
    pr = db.query(PaymentRequest).filter(PaymentRequest.id == req_id).first()
    if not pr:
        raise HTTPException(status_code=404, detail="Payment request not found")
    if pr.status != "Approved · To Post":
        raise HTTPException(status_code=400, detail="Only 'Approved · To Post' requests can be posted")

    booking = db.query(Booking).filter(Booking.code == pr.booking_code).first()
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == pr.sheet_id).first()

    pr.status = "Completed"
    pr.posted_by = current_user.name
    pr.posted_at = datetime.now()
    pr.or_number = payload.or_number.strip() if payload and payload.or_number else f"OR-{pr.id[-3:]}"
    pr.payment_date = payload.payment_date.strip() if payload and payload.payment_date else datetime.now().strftime("%Y-%m-%d")

    signed_delta = -pr.amount_usd if pr.is_refund else pr.amount_usd

    if booking:
        pax_rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        if pax_rows:
            if pr.passenger_id:
                target_rows = [p for p in pax_rows if p.id == pr.passenger_id] or [pax_rows[0]]
            else:
                target_rows = pax_rows
            share = round(signed_delta / len(target_rows), 2)
            for p in target_rows:
                if "DEP" in pr.column.upper():
                    p.dep_fcd = round(p.dep_fcd - share, 2)
                else:
                    p.full_paid = round(p.full_paid - share, 2)
            recompute_sheet_totals(db, booking.sheet_id)
        else:
            booking.paid = round(booking.paid + signed_delta, 2)
            booking.balance = round(max(0.0, booking.balance - signed_delta), 2)
            if sheet:
                sheet.paid = round(sheet.paid + signed_delta, 2)
                sheet.balance = round(max(0.0, sheet.balance - signed_delta), 2)

        if booking.balance == 0 and not booking.cancelled:
            booking.status = "Fully Paid"
            booking.is_overdue = False
            booking.due_note = "Settled"
        elif booking.paid > 0 and booking.status == "Open":
            booking.status = "Deposit paid"

    push_notification(
        db,
        category="Payments",
        title=f"{'Refund' if pr.is_refund else 'Payment'} {pr.id} Posted (${pr.amount_usd:,.2f})",
        message=f"OR# {pr.or_number} on {pr.payment_date} updated {pr.booking_code} & {pr.sheet_name}.",
        action_label="Inspect Sheet",
        action_type="sheet",
        action_target=pr.sheet_id,
    )
    log_audit(
        db,
        current_user.name,
        "Finance",
        "Refund Posted" if pr.is_refund else "Payment Posted",
        f"Posted {pr.id} (${signed_delta:,.2f}) OR# {pr.or_number} ({pr.payment_date}) to {pr.sheet_name}",
    )
    db.commit()
    db.refresh(pr)
    return pr
