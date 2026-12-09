import csv
import io
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session

from app.audit import log_audit, now_stamp
from app.auth import assert_owned_access, get_current_user, is_agent_user, require_roles
from app.database import get_db
from app.excel_exporter import generate_payment_sheet_excel
from app.models import (
    Booking,
    BookingPassenger,
    Employee,
    FieldChangeLog,
    Lead,
    LeaveRequest,
    PaymentRequest,
    PaymentSheet,
    SheetCpiPayment,
    SheetPrincessPayment,
    SystemSettings,
    User,
)
from app.pdf_generator import generate_payment_sheet_pdf
from app.pricing import recompute_sheet_totals
from app.schemas import (
    BookingOut,
    BookingPassengerOut,
    PaymentRequestOut,
    PaymentSheetOut,
    PaymentSheetUpdate,
    SettingsOut,
    SheetCpiPaymentCreate,
    SheetCpiPaymentOut,
    SheetPrincessPaymentCreate,
    SheetPrincessPaymentOut,
    SheetPrincessPaymentUpdate,
)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def _mask_passenger_for_finance(p: BookingPassengerOut, role: str) -> BookingPassengerOut:
    if role == "Finance":
        p.dob = "[RESTRICTED]"
        p.address = "[RESTRICTED]"
        p.email = "[RESTRICTED]"
        p.phone = "[RESTRICTED]"
        p.member_number = "[RESTRICTED]"
    return p


@router.get("/overview")
def get_overview(
    overdue_only: bool = False,
    search: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = db.query(SystemSettings).first()
    highlight_days = settings.dashboard_highlight_days if settings else 15
    agent_only = is_agent_user(current_user)

    sheets_q = db.query(PaymentSheet)
    req_q = db.query(PaymentRequest).filter(PaymentRequest.status == "Pending")
    leads_q = db.query(Lead).filter(Lead.stage.notin_(["Converted", "Lost"]))
    bookings_q = db.query(Booking)

    if agent_only:
        sheets_q = sheets_q.filter(
            (PaymentSheet.owner_agent == current_user.username)
            | (PaymentSheet.created_by_user_id == current_user.id)
        )
        req_q = req_q.filter(
            (PaymentRequest.owner_agent == current_user.username)
            | (PaymentRequest.created_by_user_id == current_user.id)
        )
        leads_q = leads_q.filter(
            (Lead.owner_agent == current_user.username)
            | (Lead.created_by_user_id == current_user.id)
        )
        bookings_q = bookings_q.filter(
            (Booking.owner_agent == current_user.username)
            | (Booking.created_by_user_id == current_user.id)
        )

    sheets = sheets_q.all()
    due_soon_count = sum(
        1 for s in sheets if s.is_overdue or s.days_until_due <= highlight_days
    )

    filtered_sheets = []
    q = (search or "").strip().lower()
    for s in sheets:
        if overdue_only and not (s.is_overdue or s.days_until_due <= highlight_days):
            continue
        if q and not (
            q in s.name.lower() or q in s.voyage.lower() or q in s.ship.lower()
        ):
            continue
        filtered_sheets.append(PaymentSheetOut.model_validate(s))

    pending_approvals = req_q.count()
    active_leads = leads_q.all()
    pipeline_usd = sum(l.est_value_usd for l in active_leads)
    employees = db.query(Employee).all()
    on_duty_count = sum(
        1 for e in employees if e.attendance in ("Present", "Remote")
    )
    pending_leaves = (
        db.query(LeaveRequest).filter(LeaveRequest.status == "Pending").count()
    )
    recent_bookings = bookings_q.order_by(Booking.created_at.desc()).limit(5).all()
    total_bookings = bookings_q.count()

    return {
        "kpis": {
            "pending_approvals": pending_approvals,
            "due_soon_count": due_soon_count,
            "highlight_days": highlight_days,
            "active_leads_count": len(active_leads),
            "pipeline_usd": pipeline_usd,
            "on_duty_count": on_duty_count,
            "total_employees": len(employees),
            "pending_leaves": pending_leaves,
            "total_bookings": total_bookings,
        },
        "sheets": filtered_sheets,
        "recent_bookings": [BookingOut.model_validate(b) for b in recent_bookings],
        "settings": SettingsOut.model_validate(settings) if settings else None,
    }


@router.get("/sheets", response_model=List[PaymentSheetOut])
def list_sheets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(PaymentSheet)
    if is_agent_user(current_user):
        q = q.filter(
            (PaymentSheet.owner_agent == current_user.username)
            | (PaymentSheet.created_by_user_id == current_user.id)
        )
    return q.all()


@router.get("/sheets/{sheet_id}")
def get_sheet_detail(
    sheet_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")
    bookings = db.query(Booking).filter(Booking.sheet_id == sheet_id).all()
    pax_rows = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.sheet_id == sheet_id)
        .order_by(BookingPassenger.booking_code, BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    payment_history = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.sheet_id == sheet_id, PaymentRequest.status == "Completed")
        .order_by(PaymentRequest.created_at.desc())
        .all()
    )
    princess_payments = (
        db.query(SheetPrincessPayment)
        .filter(SheetPrincessPayment.sheet_id == sheet_id)
        .order_by(SheetPrincessPayment.id)
        .all()
    )
    cpi_payments = (
        db.query(SheetCpiPayment)
        .filter(SheetCpiPayment.sheet_id == sheet_id)
        .order_by(SheetCpiPayment.id)
        .all()
    )
    return {
        "sheet": PaymentSheetOut.model_validate(sheet),
        "bookings": [BookingOut.model_validate(b) for b in bookings],
        "passenger_rows": [
            _mask_passenger_for_finance(BookingPassengerOut.model_validate(p), current_user.role)
            for p in pax_rows
        ],
        "payment_history": [PaymentRequestOut.model_validate(r) for r in payment_history],
        "princess_payments": [SheetPrincessPaymentOut.model_validate(pp) for pp in princess_payments],
        "cpi_payments": [SheetCpiPaymentOut.model_validate(cp) for cp in cpi_payments],
    }


@router.patch("/sheets/{sheet_id}", response_model=PaymentSheetOut)
def update_sheet_settings(
    sheet_id: str,
    payload: PaymentSheetUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")

    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        old_val = str(getattr(sheet, k))
        if old_val != str(v):
            setattr(sheet, k, v)
            db.add(
                FieldChangeLog(
                    entity_type="PaymentSheet",
                    entity_id=sheet_id,
                    field_name=k,
                    old_value=old_val,
                    new_value=str(v),
                    changed_by=current_user.name,
                    changed_at=now_stamp(),
                )
            )
    if "govt_tax_roundoff" in updates:
        for bk in db.query(Booking).filter(Booking.sheet_id == sheet_id, Booking.status == "Approved").all():
            bk.status = "Pending Re-Approval"
            db.add(
                FieldChangeLog(
                    entity_type="Booking",
                    entity_id=bk.code,
                    field_name="status",
                    old_value="Approved",
                    new_value="Pending Re-Approval",
                    changed_by=current_user.name,
                    changed_at=now_stamp(),
                    reason="Sheet Tax/Remittance parameter updated",
                )
            )
    recompute_sheet_totals(db, sheet_id)
    log_audit(db, current_user.name, "Sheet", "Sheet Updated", f"Updated parameters on {sheet.name}")
    db.commit()
    db.refresh(sheet)
    return sheet


@router.post("/sheets/{sheet_id}/princess-payments", response_model=SheetPrincessPaymentOut)
def add_princess_payment_ledger(
    sheet_id: str,
    payload: SheetPrincessPaymentCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")

    row = SheetPrincessPayment(
        sheet_id=sheet_id,
        pay_date=payload.pay_date,
        booking_code=payload.booking_code.upper(),
        rmtnce=payload.rmtnce,
        cc=payload.cc,
        floating=payload.floating,
        amount=payload.amount,
        notes=payload.notes,
    )
    db.add(row)
    log_audit(
        db,
        current_user.name,
        "Princess Ledger",
        "Princess Payment Recorded",
        f"Recorded ${payload.amount:,.2f} for {payload.booking_code} on {sheet.name}",
    )
    db.commit()
    db.refresh(row)
    return row


@router.patch("/princess-payments/{row_id}", response_model=SheetPrincessPaymentOut)
def update_princess_payment_ledger(
    row_id: int,
    payload: SheetPrincessPaymentUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    row = db.query(SheetPrincessPayment).filter(SheetPrincessPayment.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Princess payment row not found")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == row.sheet_id).first()
    if sheet:
        assert_owned_access(sheet, current_user, "payment sheet")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v.upper() if k == "booking_code" else v)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/princess-payments/{row_id}")
def delete_princess_payment_ledger(
    row_id: int,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    row = db.query(SheetPrincessPayment).filter(SheetPrincessPayment.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Princess payment row not found")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == row.sheet_id).first()
    if sheet:
        assert_owned_access(sheet, current_user, "payment sheet")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.post("/sheets/{sheet_id}/princess-payments/from-bookings", response_model=List[SheetPrincessPaymentOut])
def create_princess_rows_from_bookings(
    sheet_id: str,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    """Auto-populate Payment to Princess rows from active bookings on this sheet."""
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")

    existing_codes = {
        pp.booking_code
        for pp in db.query(SheetPrincessPayment).filter(SheetPrincessPayment.sheet_id == sheet_id).all()
    }
    bookings = db.query(Booking).filter(Booking.sheet_id == sheet_id, Booking.cancelled.is_(False)).all()
    created = []
    today_str = now_stamp()[:10]
    for b in bookings:
        if b.code in existing_codes:
            continue
        pax_rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == b.code).all()
        rmt_total = round(sum(p.ttl_rmt_to_pcla for p in pax_rows), 2)
        row = SheetPrincessPayment(
            sheet_id=sheet_id,
            pay_date=today_str,
            booking_code=b.code,
            rmtnce=rmt_total,
            cc=0.0,
            floating=0.0,
            amount=rmt_total,
            notes=f"Auto-generated remittance ({len(pax_rows)} pax)",
        )
        db.add(row)
        created.append(row)
    if created:
        log_audit(db, current_user.name, "Princess Ledger", "Auto-Created Rows", f"Generated {len(created)} Princess remittance row(s) on {sheet.name}")
    db.commit()
    for r in created:
        db.refresh(r)
    return created


@router.post("/sheets/{sheet_id}/cpi-payments", response_model=SheetCpiPaymentOut)
def add_cpi_payment_ledger(
    sheet_id: str,
    payload: SheetCpiPaymentCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")

    row = SheetCpiPayment(
        sheet_id=sheet_id,
        or_number=payload.or_number.strip(),
        description=payload.description.strip(),
        pay_date=payload.pay_date.strip(),
        amount_usd=round(float(payload.amount_usd), 2),
        entry_type=payload.entry_type,
    )
    db.add(row)
    log_audit(db, current_user.name, "CPI Ledger", f"{payload.entry_type} Row Added", f"Added ${row.amount_usd:,.2f} ({row.description}) on {sheet.name}")
    db.commit()
    db.refresh(row)
    return row


@router.delete("/cpi-payments/{row_id}")
def delete_cpi_payment_ledger(
    row_id: int,
    current_user: User = Depends(require_roles(["Booking Team", "Finance", "Approver"])),
    db: Session = Depends(get_db),
):
    row = db.query(SheetCpiPayment).filter(SheetCpiPayment.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="CPI payment row not found")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == row.sheet_id).first()
    if sheet:
        assert_owned_access(sheet, current_user, "payment sheet")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/sheets/{sheet_id}/pdf")
def export_sheet_pdf(
    sheet_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    passengers = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.sheet_id == sheet_id)
        .order_by(BookingPassenger.booking_code, BookingPassenger.sort_order)
        .all()
    )
    reqs = db.query(PaymentRequest).filter(PaymentRequest.sheet_id == sheet_id).all()
    p_pays = db.query(SheetPrincessPayment).filter(SheetPrincessPayment.sheet_id == sheet_id).all()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    pdf_bytes = generate_payment_sheet_pdf(sheet, passengers, reqs, p_pays, settings)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=CPI_Sheet_{sheet.id}.pdf"},
    )


@router.get("/sheets/{sheet_id}/excel")
def export_sheet_excel(
    sheet_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")
    passengers = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.sheet_id == sheet_id)
        .order_by(BookingPassenger.booking_code, BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    xlsx_bytes = generate_payment_sheet_excel(sheet, passengers, settings)
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=CPI_Sheet_{sheet.id}.xlsx"},
    )


@router.get("/sheets/export/csv")
def export_sheets_csv(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(PaymentSheet)
    if is_agent_user(current_user):
        q = q.filter(
            (PaymentSheet.owner_agent == current_user.username)
            | (PaymentSheet.created_by_user_id == current_user.id)
        )
    sheets = q.all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Sheet", "Voyage", "Ship", "Bookings", "Pax", "TotalDue", "Paid", "BalanceDue", "CommFare", "TtlRmtPcLa", "GsaRevUsd", "Status"])
    for s in sheets:
        writer.writerow([s.name, s.voyage, s.ship, s.bookings_count, s.pax, s.total_due, s.paid, s.balance, s.comm_fare_total, s.ttl_rmt_to_pcla, s.gsa_rev_usd, s.status])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=CPI_Payment_Sheets.csv"},
    )
