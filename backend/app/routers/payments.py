from datetime import date, datetime
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.audit import log_audit, now_stamp, push_notification
from app.auth import assert_owned_access, get_current_user, is_agent_user, require_roles
from app.database import get_db
from app.models import (
    Booking,
    BookingPassenger,
    FieldChangeLog,
    PaymentRequest,
    PaymentSheet,
    SheetCpiPayment,
    SheetPrincessPayment,
    SystemSettings,
    User,
)
from app.pricing import recompute_passenger, recompute_sheet_totals
from app.schemas import (
    BookingPassengerOut,
    FinanceBookingDatesUpdate,
    FinanceReceivePaymentPayload,
    FinanceRemitPclaPayload,
    PaymentRequestCreate,
    PaymentRequestOut,
    PostPaymentPayload,
    RejectPaymentRequest,
    SheetCpiPaymentOut,
    SheetPrincessPaymentOut,
)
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


DEFAULT_FINANCE_BANKS = [
    {"bank": "BPI", "branch": "Salcedo Tordesillas", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "0364-0106-05", "currency": "USD / PHP"},
    {"bank": "BDO", "branch": "La Fuerza Branch", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "1048-8004-9231", "currency": "USD / PHP"},
]


def _compute_due_badge(due_str: str, paid_flag: bool, fallback_overdue: bool, days_until: Optional[int]) -> str:
    if paid_flag:
        return "Paid"
    parsed_dt = None
    for fmt in ("%d %b %Y", "%Y-%m-%d", "%d-%b-%y", "%d-%b-%Y"):
        try:
            parsed_dt = datetime.strptime((due_str or "").strip(), fmt).date()
            break
        except ValueError:
            continue
    if parsed_dt is not None:
        diff = (parsed_dt - date.today()).days
        if diff < 0:
            return "Overdue"
        if diff <= 15:
            return "Due Soon"
        return "Scheduled"
    if fallback_overdue or (days_until is not None and days_until < 0):
        return "Overdue"
    if days_until is not None and days_until <= 15:
        return "Due Soon"
    return "Scheduled"


@router.get("/finance-overview")
def get_finance_tax_remittance_overview(
    current_user: User = Depends(require_roles(["Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Approved & Completed sheets/bookings with per-Booking Excel aggregation, deposit/final due tracking, and PC-LA remittance."""
    approved_reqs = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.status.in_(["Approved · To Post", "Completed"]))
        .order_by(PaymentRequest.created_at.desc())
        .all()
    )
    approved_booking_rows = (
        db.query(Booking)
        .filter(Booking.status.in_(["Approved", "Fully Paid"]))
        .order_by(Booking.created_at.desc())
        .all()
    )

    sheet_ids = []
    req_by_sheet: dict[str, list[PaymentRequest]] = {}
    approved_codes_by_sheet: dict[str, set[str]] = {}
    for r in approved_reqs:
        if r.sheet_id not in req_by_sheet:
            req_by_sheet[r.sheet_id] = []
            sheet_ids.append(r.sheet_id)
        req_by_sheet[r.sheet_id].append(r)
        approved_codes_by_sheet.setdefault(r.sheet_id, set()).add(r.booking_code)

    for b in approved_booking_rows:
        if b.sheet_id not in approved_codes_by_sheet:
            approved_codes_by_sheet[b.sheet_id] = set()
        if b.sheet_id not in req_by_sheet:
            req_by_sheet[b.sheet_id] = []
            sheet_ids.append(b.sheet_id)
        approved_codes_by_sheet[b.sheet_id].add(b.code)

    items = []
    for sid in sheet_ids:
        sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sid).first()
        if not sheet:
            continue
        pax_rows = db.query(BookingPassenger).filter(BookingPassenger.sheet_id == sid).all()
        cruise_fare = round(sum(p.cruise_rate for p in pax_rows), 2)
        govt_taxes = round(sum(p.govt_taxes for p in pax_rows), 2)
        z13 = round(float(sheet.govt_tax_roundoff or 0.0), 2)
        ncf_port = round(sum((p.port_expenses or 0.0) + (getattr(p, "ncf_amount", 0.0) or 0.0) for p in pax_rows), 2)
        roe = float(sheet.roe or 55.0)
        gsa_php = round(sheet.gsa_rev_usd * roe, 2)
        php_total_val = round(sheet.total_due * roe, 2)
        reqs = req_by_sheet.get(sid, [])
        to_post_count = sum(1 for x in reqs if x.status == "Approved · To Post")
        completed_count = sum(1 for x in reqs if x.status == "Completed")
        approved_codes = sorted(approved_codes_by_sheet.get(sid, set()))
        items.append({
            "sheet_id": sheet.id,
            "sheet_name": sheet.name,
            "voyage": sheet.voyage,
            "ship": sheet.ship,
            "sailing_date": sheet.sailing_date,
            "owner_agent": sheet.owner_agent or "—",
            "booking_codes": approved_codes,
            "pax": sheet.pax,
            "cruise_fare": cruise_fare,
            "total_due": sheet.total_due,
            "paid": sheet.paid,
            "balance": sheet.balance,
            "govt_taxes": govt_taxes,
            "z13_roundoff": z13,
            "govt_taxes_and_z13": round(govt_taxes + z13, 2),
            "port_expenses": ncf_port,
            "ttl_rmt_to_pcla": sheet.ttl_rmt_to_pcla,
            "gsa_rev_usd": sheet.gsa_rev_usd,
            "roe": roe,
            "gsa_rev_php": gsa_php,
            "php_value": php_total_val,
            "to_post_count": to_post_count,
            "completed_count": completed_count,
        })

    approved_bookings_out = []
    sheet_map = {s.id: s for s in db.query(PaymentSheet).filter(PaymentSheet.id.in_(sheet_ids)).all()} if sheet_ids else {}
    cpi_by_sheet: dict[str, list] = {}
    pcla_by_sheet: dict[str, list] = {}
    for sid in sheet_ids:
        cpi_rows = db.query(SheetCpiPayment).filter(SheetCpiPayment.sheet_id == sid).order_by(SheetCpiPayment.id).all()
        pcla_rows = db.query(SheetPrincessPayment).filter(SheetPrincessPayment.sheet_id == sid).order_by(SheetPrincessPayment.id).all()
        cpi_by_sheet[sid] = [SheetCpiPaymentOut.model_validate(c).model_dump(by_alias=True) for c in cpi_rows]
        pcla_by_sheet[sid] = [SheetPrincessPaymentOut.model_validate(p).model_dump(by_alias=True) for p in pcla_rows]

    for b in approved_booking_rows:
        sh = sheet_map.get(b.sheet_id)
        roe = float(sh.roe if sh and sh.roe else 55.0)
        pax_rows = (
            db.query(BookingPassenger)
            .filter(BookingPassenger.booking_code == b.code)
            .order_by(BookingPassenger.sort_order, BookingPassenger.id)
            .all()
        )
        cruise_fare = round(sum(p.cruise_rate for p in pax_rows), 2)
        total_due = round(sum(p.total_due for p in pax_rows), 2) if pax_rows else round(b.total_due, 2)
        dep_fcd_total = round(sum(p.dep_fcd for p in pax_rows), 2)
        full_paid_total = round(sum(p.full_paid for p in pax_rows), 2)
        final_due_payment = round(sum(p.balance_due for p in pax_rows), 2) if pax_rows else round(b.balance, 2)
        comm_fare = round(sum(p.comm_fare for p in pax_rows), 2)
        govt_taxes = round(sum(p.govt_taxes for p in pax_rows), 2)
        port_ncf = round(sum((p.port_expenses or 0.0) + (getattr(p, "ncf_amount", 0.0) or 0.0) for p in pax_rows), 2)
        ttl_rmt = round(sum(p.ttl_rmt_to_pcla for p in pax_rows), 2)
        gsa_rev = round(sum(p.gsa_rev for p in pax_rows), 2)
        z13 = round(float(sh.govt_tax_roundoff or 0.0), 2) if sh else 0.0

        dep_due_amt = (
            round(float(b.deposit_due_amount), 2)
            if b.deposit_due_amount is not None
            else round(total_due * 0.30, 2)
        )
        dep_received = bool(
            b.deposit_received
            or (dep_due_amt > 0 and abs(dep_fcd_total) >= dep_due_amt - 0.01)
        )
        final_paid = bool(b.final_payment_paid or b.status == "Fully Paid" or final_due_payment <= 0.01)
        final_due_dt = b.due_date or (sh.full_payment_due if sh else "")
        dep_due_dt = (b.deposit_due_date or "").strip() or final_due_dt
        final_badge = _compute_due_badge(final_due_dt, final_paid, b.is_overdue, sh.days_until_due if sh else None)
        dep_badge = _compute_due_badge(dep_due_dt, dep_received, False, sh.days_until_due if sh else None)

        try:
            banks = json.loads(sh.bank_accounts_json or "[]") if sh else DEFAULT_FINANCE_BANKS
            if not banks:
                banks = DEFAULT_FINANCE_BANKS
        except Exception:
            banks = DEFAULT_FINANCE_BANKS

        masked_pax = []
        for p in pax_rows:
            out = BookingPassengerOut.model_validate(p)
            if current_user.role == "Finance":
                out.dob = "[RESTRICTED]"
                out.address = "[RESTRICTED]"
                out.email = "[RESTRICTED]"
                out.phone = "[RESTRICTED]"
                out.member_number = "[RESTRICTED]"
            masked_pax.append(out.model_dump(by_alias=True))

        approved_bookings_out.append({
            "code": b.code,
            "sheet_id": b.sheet_id,
            "sheet_name": b.sheet_name,
            "travel_agency": b.handling_agent or b.sheet_name,
            "voyage": b.voyage,
            "ship": b.ship,
            "sailing": b.sailing,
            "cabin": b.cabin,
            "pax": b.pax,
            "status": b.status,
            "owner_agent": b.owner_agent or "—",
            "cruise_fare": cruise_fare,
            "total_due": total_due,
            "dep_fcd_total": dep_fcd_total,
            "full_paid_total": full_paid_total,
            "final_due_payment": final_due_payment,
            "final_payment_due_date": final_due_dt,
            "final_due_badge": final_badge,
            "deposit_due_amount": dep_due_amt,
            "deposit_due_date": dep_due_dt,
            "deposit_due_badge": dep_badge,
            "deposit_received": dep_received,
            "final_payment_paid": final_paid,
            "remitted_to_pcla": bool(b.remitted_to_pcla),
            "remittance_date": b.remittance_date or "",
            "remittance_ref": b.remittance_ref or "",
            "remittance_channel": b.remittance_channel or "",
            "comm_fare": comm_fare,
            "govt_taxes": govt_taxes,
            "z13_roundoff": z13,
            "port_ncf": port_ncf,
            "ttl_rmt_to_pcla": ttl_rmt,
            "gsa_rev": gsa_rev,
            "roe": roe,
            "gsa_rev_php": round(gsa_rev * roe, 2),
            "php_value": round(total_due * roe, 2),
            "passengers": masked_pax,
            "cpi_payments": cpi_by_sheet.get(b.sheet_id, []),
            "princess_payments": pcla_by_sheet.get(b.sheet_id, []),
            "bank_accounts": banks,
        })

    total_final_due_rec = round(sum(max(0.0, ab["final_due_payment"]) for ab in approved_bookings_out), 2)
    total_deposit_30 = round(sum(ab["deposit_due_amount"] for ab in approved_bookings_out), 2)
    total_deposit_unpaid = round(sum(0.0 if ab["deposit_received"] else ab["deposit_due_amount"] for ab in approved_bookings_out), 2)
    total_comm_fare = round(sum(ab["comm_fare"] for ab in approved_bookings_out), 2)
    total_rmt_sum = round(sum(ab["ttl_rmt_to_pcla"] for ab in approved_bookings_out), 2)
    total_gsa_usd = round(sum(ab["gsa_rev"] for ab in approved_bookings_out), 2)
    total_gsa_php = round(sum(ab["gsa_rev_php"] for ab in approved_bookings_out), 2)
    total_govt = round(sum(ab["govt_taxes"] for ab in approved_bookings_out), 2)
    total_z13 = round(sum(i["z13_roundoff"] for i in items), 2)
    total_port_ncf = round(sum(ab["port_ncf"] for ab in approved_bookings_out), 2)
    total_cruise = round(sum(ab["cruise_fare"] for ab in approved_bookings_out), 2)
    total_due_all = round(sum(ab["total_due"] for ab in approved_bookings_out), 2)
    total_php_val = round(sum(ab["php_value"] for ab in approved_bookings_out), 2)

    return {
        "sheets": items,
        "approved_bookings": approved_bookings_out,
        "totals": {
            "total_final_due_receivable": total_final_due_rec,
            "total_deposit_due": total_deposit_30,
            "total_deposit_unpaid": total_deposit_unpaid,
            "total_comm_fare": total_comm_fare,
            "total_cruise_fare": total_cruise,
            "total_due": total_due_all,
            "govt_taxes": total_govt,
            "z13_roundoff": total_z13,
            "govt_taxes_and_z13": round(total_govt + total_z13, 2),
            "port_expenses": total_port_ncf,
            "ttl_rmt_to_pcla": total_rmt_sum,
            "gsa_rev_usd": total_gsa_usd,
            "gsa_rev_php": total_gsa_php,
            "total_php_value": total_php_val,
        },
    }


@router.patch("/finance/bookings/{code}/dates")
def update_finance_booking_dates(
    code: str,
    payload: FinanceBookingDatesUpdate,
    current_user: User = Depends(require_roles(["Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Allow Finance to edit Final Payment Due Date, Deposit Due Amount, and Deposit Due Date."""
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    stamp = now_stamp()
    changes = []
    if payload.final_payment_due_date is not None and payload.final_payment_due_date.strip() != booking.due_date:
        old = booking.due_date
        booking.due_date = payload.final_payment_due_date.strip()
        changes.append(("due_date", old, booking.due_date))
    if payload.deposit_due_date is not None and payload.deposit_due_date.strip() != booking.deposit_due_date:
        old = booking.deposit_due_date
        booking.deposit_due_date = payload.deposit_due_date.strip()
        changes.append(("deposit_due_date", old, booking.deposit_due_date))
    if payload.deposit_due_amount is not None:
        new_amt = round(max(0.0, float(payload.deposit_due_amount)), 2)
        old = str(booking.deposit_due_amount)
        booking.deposit_due_amount = new_amt
        changes.append(("deposit_due_amount", old, str(new_amt)))
    for fld, old_v, new_v in changes:
        db.add(
            FieldChangeLog(
                entity_type="Booking",
                entity_id=booking.code,
                field_name=fld,
                old_value=old_v,
                new_value=new_v,
                changed_by=current_user.name,
                changed_at=stamp,
                reason="Finance Dashboard due date / deposit schedule update",
            )
        )
    if changes:
        log_audit(db, current_user.name, "Finance", "Due Dates Updated", f"Updated schedule on {booking.code}")
    db.commit()
    return {"ok": True, "code": booking.code}


@router.post("/finance/bookings/{code}/receive-payment")
def receive_finance_booking_payment(
    code: str,
    payload: FinanceReceivePaymentPayload,
    current_user: User = Depends(require_roles(["Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Post a Deposit (DEP FCD U) or Final Payment (FULL V) directly from Finance Dashboard."""
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    stage = (payload.payment_stage or "deposit").strip().lower()
    if stage not in ("deposit", "final"):
        raise HTTPException(status_code=400, detail="payment_stage must be 'deposit' or 'final'")
    amt = round(float(payload.amount_received or 0.0), 2)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Amount received must be positive")
    or_num = (payload.or_number or "").strip()
    if not or_num:
        raise HTTPException(status_code=400, detail="OR # is required")

    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == booking.sheet_id).first()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    pax_rows = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.booking_code == booking.code)
        .order_by(BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )

    stamp = now_stamp()
    if pax_rows:
        # Proportional distribution based on passenger balance/total_due (fallback equal split), keeping exact cent sum
        weights = [max(0.0, p.balance_due if stage == "final" else p.total_due) for p in pax_rows]
        w_sum = sum(weights)
        remaining = amt
        for idx, p in enumerate(pax_rows):
            if idx == len(pax_rows) - 1:
                share = round(remaining, 2)
            else:
                ratio = (weights[idx] / w_sum) if w_sum > 0 else (1.0 / len(pax_rows))
                share = round(amt * ratio, 2)
                remaining = round(remaining - share, 2)
            if stage == "deposit":
                p.dep_fcd = round(p.dep_fcd - share, 2)
            else:
                p.full_paid = round(p.full_paid - share, 2)
            recompute_passenger(p, settings, sheet, booking)
        db.flush()
        recompute_sheet_totals(db, booking.sheet_id)
        new_balance = round(sum(p.balance_due for p in pax_rows), 2)
    else:
        booking.paid = round(booking.paid + amt, 2)
        booking.balance = round(max(0.0, booking.balance - amt), 2)
        new_balance = booking.balance

    if stage == "deposit":
        booking.deposit_received = True
    if stage == "final" and new_balance <= 0.01:
        booking.final_payment_paid = True
        booking.status = "Fully Paid"
        booking.is_overdue = False
        booking.due_note = "Settled"
    elif new_balance <= 0.01:
        booking.final_payment_paid = True

    stage_label = "Deposit (DEP FCD)" if stage == "deposit" else "Final Payment (FULL)"
    db.add(
        SheetCpiPayment(
            sheet_id=booking.sheet_id,
            or_number=or_num,
            description=f"{booking.code} · {stage_label} · {payload.payment_mode} ({payload.bank_account})"
            + (f" · {payload.notes.strip()}" if payload.notes.strip() else ""),
            pay_date=(payload.date_paid or stamp[:10]).strip(),
            amount_usd=amt,
            entry_type="Manual",
        )
    )
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="DEP (FCD) (U)" if stage == "deposit" else "FULL (V)",
            old_value="",
            new_value=f"-${amt:,.2f} (OR# {or_num})",
            changed_by=current_user.name,
            changed_at=stamp,
            reason=f"{stage_label} via {payload.payment_mode} ({payload.bank_account}) on {payload.date_paid}",
        )
    )
    log_audit(
        db,
        current_user.name,
        "Finance",
        f"{stage_label} Recorded",
        f"{booking.code}: ${amt:,.2f} OR# {or_num} ({payload.payment_mode}/{payload.bank_account}), Balance ${new_balance:,.2f}",
    )
    push_notification(
        db,
        category="Payments",
        title=f"{booking.code} {stage_label} Received (${amt:,.2f})",
        message=f"OR# {or_num} posted to {booking.sheet_name}. Remaining balance: ${new_balance:,.2f}",
        action_label="Open Finance",
        action_type="tab",
        action_target="finance",
    )
    db.commit()
    return {
        "ok": True,
        "code": booking.code,
        "payment_stage": stage,
        "amount_received": amt,
        "new_balance": new_balance,
        "deposit_received": booking.deposit_received,
        "final_payment_paid": booking.final_payment_paid,
        "status": booking.status,
    }


@router.post("/finance/bookings/{code}/remit-pcla")
def mark_remitted_to_pcla(
    code: str,
    payload: FinanceRemitPclaPayload,
    current_user: User = Depends(require_roles(["Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Record Princess Cruises (PC-LA) remittance for an Approved Booking ID."""
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    ref = (payload.reference_number or "").strip()
    if not ref:
        raise HTTPException(status_code=400, detail="Reference number is required")
    channel = (payload.channel or "RMTNCE").strip().upper()
    if channel not in ("RMTNCE", "CC", "FLOATING"):
        channel = "RMTNCE"

    pax_rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
    default_rmt = round(sum(p.ttl_rmt_to_pcla for p in pax_rows), 2)
    amt = round(float(payload.amount_usd if payload.amount_usd is not None and payload.amount_usd > 0 else default_rmt), 2)
    remit_date = (payload.remittance_date or now_stamp()[:10]).strip()

    booking.remitted_to_pcla = True
    booking.remittance_date = remit_date
    booking.remittance_ref = ref
    booking.remittance_channel = channel

    db.add(
        SheetPrincessPayment(
            sheet_id=booking.sheet_id,
            pay_date=remit_date,
            booking_code=booking.code,
            rmtnce=amt if channel == "RMTNCE" else 0.0,
            cc=amt if channel == "CC" else 0.0,
            floating=amt if channel == "FLOATING" else 0.0,
            amount=amt,
            notes=f"Ref: {ref}" + (f" · {payload.notes.strip()}" if payload.notes.strip() else ""),
        )
    )
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="TTL RMT TO PC-LA",
            old_value="Pending Remittance",
            new_value=f"Remitted ${amt:,.2f} ({channel} · {ref})",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=f"Remitted to Princess PC-LA on {remit_date}",
        )
    )
    log_audit(
        db,
        current_user.name,
        "Princess Remittance",
        "Marked Remitted to PC-LA",
        f"{booking.code}: ${amt:,.2f} via {channel} (Ref: {ref}) on {remit_date}",
    )
    db.commit()
    return {
        "ok": True,
        "code": booking.code,
        "remitted_to_pcla": True,
        "remittance_date": remit_date,
        "remittance_ref": ref,
        "remittance_channel": channel,
        "amount_usd": amt,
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
    if not booking.cancelled and booking.status not in ("Pending Re-Approval", "Fully Paid"):
        booking.status = "Pending Approver"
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
    booking = db.query(Booking).filter(Booking.code == pr.booking_code).first()
    if booking and not booking.cancelled:
        booking.status = "Rejected (Needs Revision)"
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
