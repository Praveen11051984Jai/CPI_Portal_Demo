import json
import math
import re
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.audit import log_audit, now_stamp, push_notification
from app.auth import assert_owned_access, get_current_user, is_agent_user, require_roles
from app.database import get_db
from app.models import (
    Booking,
    BookingCpiPayment,
    BookingPassenger,
    BookingPclaxPayment,
    FieldChangeLog,
    NcfRate,
    PaymentSheet,
    SheetCpiPayment,
    SheetPrincessPayment,
    SystemSettings,
    User,
)
from app.pdf_generator import generate_confirmation_pdf
from app.pdf_parser import parse_princess_confirmation_pdf
from app.pricing import (
    _negate_payment,
    build_corrected_values_snapshot,
    recompute_passenger,
    recompute_sheet_totals,
)
from app.schemas import (
    BookingCpiPaymentCreate,
    BookingCpiPaymentOut,
    BookingCreate,
    BookingFullUpdate,
    BookingOut,
    BookingPassengerOut,
    BookingPassengerUpdate,
    BookingPclaxPaymentCreate,
    BookingPclaxPaymentOut,
    BookingUpdate,
    FieldChangeLogOut,
    RejectPaymentRequest,
    VisaUpdate,
)
from app.storage import save_uploaded_file

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


BOOKING_FINANCIAL_FIELDS = {
    "agent_comm_pct",
    "ncf_comm_pct",
    "ncf_remit_pct",
    "cruise_comm_pct",
    "cfw_comm_pct",
    "air_comm_pct",
    "promo_code",
    "promo_discount_type",
    "promo_discount_value",
}
PAX_FINANCIAL_FIELDS = {
    "cruise_rate",
    "fcc_goodwill",
    "agent_comm_pct",
    "cfw",
    "trfs",
    "pckgs",
    "flight_choice",
    "air_fees",
    "special_services",
    "port_expenses",
    "ncf_amount",
    "govt_taxes",
}


def _safe_float(val, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        f = float(val)
        return default if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return default


def _compose_pax_full_name(full_name: str, title: str, last_name: str, first_middle: str, fallback_idx: int) -> str:
    ln = (last_name or "").strip().upper()
    fm = (first_middle or "").strip().upper()
    tt = (title or "").strip().upper()
    if ln or fm:
        if ln and fm and tt:
            return f"{ln}, {fm} {tt}"
        if ln and fm:
            return f"{ln}, {fm}"
        return f"{ln} {fm} {tt}".strip()
    return (full_name or "").strip().upper() or f"GUEST {fallback_idx}"


def _orig_pdf_booking_val(booking: Booking, field: str) -> str:
    try:
        ext = json.loads(booking.original_extracted_json or "{}")
    except Exception:
        ext = {}
    if field == "cabin":
        return str(ext.get("cabin", ""))
    if field == "handling_agent":
        return str(ext.get("handling_agent", ""))
    if field == "stateroom_type":
        return str(ext.get("cabin", ""))
    return str(ext.get(field, ""))


def _orig_pdf_pax_val(pax: BookingPassenger, field: str) -> str:
    if field == "full_name":
        return pax.orig_full_name or pax.full_name
    if field == "cruise_rate":
        return str(pax.orig_cruise_rate)
    if field == "port_expenses":
        return str(pax.orig_port_expenses)
    if field == "govt_taxes":
        return str(pax.orig_govt_taxes)
    return ""


def _is_approver(user: User) -> bool:
    return bool(user.approver or user.role in ("Approver", "Super User / Admin"))


def _log_agt_override(
    db: Session,
    booking_code: str,
    entity_id: str,
    entity_type: str,
    prev_rate: float,
    new_rate: float,
    user: User,
    reason: str,
) -> None:
    stamp = now_stamp()
    meta = {
        "previous_rate": float(prev_rate),
        "new_rate": float(new_rate),
        "changed_by": user.name,
        "timestamp": stamp,
        "reason": reason,
    }
    db.add(
        FieldChangeLog(
            entity_type=entity_type,
            entity_id=entity_id,
            field_name="agent_comm_pct (K6)",
            old_value=f"{prev_rate}%",
            new_value=f"{new_rate}%",
            changed_by=user.name,
            changed_at=stamp,
            reason=reason,
            metadata_json=json.dumps(meta),
        )
    )
    log_audit(
        db,
        user.name,
        "Less AGT Override",
        f"K6 Rate Changed ({booking_code})",
        f"prev={prev_rate}% -> new={new_rate}% | by={user.name} | timestamp={stamp} | reason={reason}",
    )


def _trigger_reapproval_if_needed(
    db: Session,
    booking: Booking,
    was_approved: bool,
    financial_diffs: List[str],
    user: User,
) -> None:
    if not was_approved or not financial_diffs:
        return
    stamp = now_stamp()
    prev_status = booking.status
    booking.status = "Pending Re-Approval"
    summary = "; ".join(financial_diffs)
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="status",
            old_value=prev_status,
            new_value="Pending Re-Approval",
            changed_by=user.name,
            changed_at=stamp,
            reason=f"Financial modification on approved booking: {summary}",
            metadata_json=json.dumps({
                "diffs": financial_diffs,
                "changed_by": user.name,
                "timestamp": stamp,
            }),
        )
    )
    log_audit(
        db,
        user.name,
        "Financial Audit",
        "Booking Moved to Pending Re-Approval",
        f"{booking.code}: {summary}",
    )
    push_notification(
        db,
        category="Approvals",
        title=f"Re-Approval Required: {booking.code}",
        message=f"{user.name} modified financial fields ({summary}).",
        action_label="Review Approval",
        action_type="tab",
        action_target="approvals",
    )


def _mask_booking_for_finance(b: BookingOut, role: str) -> BookingOut:
    if role == "Finance":
        b.visa_ready = 0
        b.visa_total = 0
    return b


DEFAULT_SHEET_BANKS_JSON = json.dumps([
    {"bank": "BPI", "branch": "Salcedo Tordesillas", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "0364-0106-05", "currency": "USD / PHP"},
    {"bank": "BDO", "branch": "La Fuerza Branch", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "1048-8004-9231", "currency": "USD / PHP"},
])

STANDARD_CPI_CANCELLATION_JSON = json.dumps([
    {"days": "75 Days or More Prior to Sailing", "fee": "NONE (Full Refund less Admin Fee)"},
    {"days": "74 to 60 Days Prior to Sailing", "fee": "Deposit / 20% of Total Charges"},
    {"days": "59 to 30 Days Prior to Sailing", "fee": "50% of Total Charges"},
    {"days": "29 to 15 Days Prior to Sailing", "fee": "75% of Total Charges"},
    {"days": "14 Days or Less Prior to Sailing", "fee": "100% of Total Charges (Non-Refundable)"},
])

STANDARD_CPI_CHECKLIST_JSON = json.dumps([
    {"id": "chk-1", "label": "Passport Copy Uploaded", "done": False},
    {"id": "chk-2", "label": "Visa Copy Verified", "done": False},
    {"id": "chk-3", "label": "Deposit Payment Collected", "done": False},
    {"id": "chk-4", "label": "Remitted to PCLAX", "done": False},
    {"id": "chk-5", "label": "Final Payment Collected", "done": False},
    {"id": "chk-6", "label": "E-Docs Sent to Passenger", "done": False},
])


def _sync_booking_lifecycle_status(booking: Booking) -> None:
    """Keep booking status cleanly aligned to Open / Deposited / Fully Paid / Cancelled."""
    if booking.cancelled or booking.status == "Cancelled":
        booking.status = "Cancelled"
        return
    if booking.status in ("Approved", "Pending Re-Approval", "Pending Approver", "Rejected (Needs Revision)"):
        return
    if float(booking.balance or 0.0) <= 0.01 and float(booking.paid or 0.0) > 0.0:
        booking.status = "Fully Paid"
        booking.final_payment_paid = True
    elif float(booking.paid or 0.0) > 0.01 or booking.deposit_received:
        booking.status = "Deposited"
    else:
        booking.status = "Open"


def _resolve_or_create_sheet(
    db: Session,
    sheet_id: str,
    parsed_meta: dict,
    settings: SystemSettings,
    fallback_code: str,
    current_user: User,
    travel_agency_override: str = "",
) -> PaymentSheet:
    if sheet_id and sheet_id != "AUTO":
        sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
        if sheet:
            assert_owned_access(sheet, current_user, "payment sheet")
            return sheet

    voyage = (parsed_meta.get("voyage") or "V001").strip().upper()
    agent = (travel_agency_override or parsed_meta.get("handling_agent") or "").strip()
    ship = (parsed_meta.get("ship") or "Princess Cruises").strip()
    sailing = (parsed_meta.get("sailing") or "TBA").strip()
    sailing_iso = parsed_meta.get("sailing_iso") or ""
    sailing_dt = None
    if sailing_iso:
        try:
            sailing_dt = date.fromisoformat(sailing_iso)
        except ValueError:
            sailing_dt = None

    # Match existing sheet owned by current agent (or any for admin/approver)
    existing_q = db.query(PaymentSheet).filter(PaymentSheet.voyage == voyage)
    if is_agent_user(current_user):
        existing_q = existing_q.filter(
            (PaymentSheet.owner_agent == current_user.username)
            | (PaymentSheet.created_by_user_id == current_user.id)
        )
    existing_sheets = existing_q.all()
    if agent:
        ag_low = agent.lower()[:6]
        for s in existing_sheets:
            if ag_low in s.name.lower():
                return s
    if existing_sheets and not agent:
        return existing_sheets[0]

    # Create a new PaymentSheet automatically from PDF details
    base_slug = re.sub(r"[^A-Z0-9]+", "-", (agent or fallback_code).upper()).strip("-")[:24]
    new_sheet_id = f"{base_slug}-{voyage}" if base_slug else f"{fallback_code}-{voyage}"
    if db.query(PaymentSheet).filter(PaymentSheet.id == new_sheet_id).first():
        new_sheet_id = f"{new_sheet_id}-{fallback_code}"

    due_date_str = parsed_meta.get("final_payment_due") or "TBA"
    days_until = 90
    if sailing_dt:
        due_dt = sailing_dt - timedelta(days=settings.full_payment_due_days or 90)
        due_date_str = parsed_meta.get("final_payment_due") or due_dt.strftime("%d %b %Y")
        days_until = (due_dt - date.today()).days

    sheet = PaymentSheet(
        id=new_sheet_id,
        name=agent.upper() if agent else f"DIRECT - {fallback_code}",
        subtitle=f"{voyage} · {parsed_meta.get('voyage_title') or ship}",
        voyage=voyage,
        sailing_date=sailing,
        sailing_dt=sailing_dt,
        ship=ship,
        roe=settings.roe,
        govt_tax_roundoff=0.0,
        full_payment_due=due_date_str,
        due_note=f"in {days_until} days" if days_until >= 0 else f"{abs(days_until)} days overdue",
        is_overdue=days_until < 0,
        days_until_due=days_until,
        status="Open",
        cancellation_schedule_json=json.dumps(parsed_meta.get("cancellations", [])),
        bank_accounts_json=DEFAULT_SHEET_BANKS_JSON,
        owner_agent=current_user.username,
        created_by_user_id=current_user.id,
    )
    db.add(sheet)
    db.flush()
    return sheet


@router.get("", response_model=List[BookingOut])
def list_bookings(
    search: Optional[str] = None,
    source: Optional[str] = None,
    ship: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Booking)
    if is_agent_user(current_user):
        query = query.filter(
            (Booking.owner_agent == current_user.username)
            | (Booking.created_by_user_id == current_user.id)
        )
    if source and source != "all":
        query = query.filter(Booking.source == source)
    if ship and ship != "all":
        query = query.filter(Booking.ship == ship)
    bookings = query.order_by(Booking.created_at.desc()).all()
    if search:
        q = search.strip().lower()
        bookings = [
            b
            for b in bookings
            if q in b.code.lower()
            or q in b.passengers.lower()
            or q in b.sheet_name.lower()
        ]
    return [_mask_booking_for_finance(BookingOut.model_validate(b), current_user.role) for b in bookings]


@router.get("/{code}/passengers", response_model=List[BookingPassengerOut])
def get_booking_passengers(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")
    rows = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.booking_code == code.upper())
        .order_by(BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    res = []
    for p in rows:
        out = BookingPassengerOut.model_validate(p)
        if current_user.role == "Finance":
            out.dob = "[RESTRICTED]"
            out.address = "[RESTRICTED]"
            out.email = "[RESTRICTED]"
            out.phone = "[RESTRICTED]"
            out.member_number = "[RESTRICTED]"
        res.append(out)
    return res


@router.get("/{code}/history", response_model=List[FieldChangeLogOut])
def get_booking_change_history(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")
    return (
        db.query(FieldChangeLog)
        .filter(
            (FieldChangeLog.entity_id == code_up)
            | (FieldChangeLog.entity_id.like(f"{code_up}:%"))
        )
        .order_by(FieldChangeLog.id.desc())
        .limit(100)
        .all()
    )


@router.patch("/{code}", response_model=BookingOut)
def update_booking(
    code: str,
    payload: BookingUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    old_sheet_id = booking.sheet_id
    was_approved = booking.status == "Approved"
    reason = (payload.change_reason or "").strip()
    updates = payload.model_dump(exclude_unset=True, exclude={"change_reason"})

    if "agent_comm_pct" in updates:
        updates["agent_comm_pct"] = _safe_float(updates["agent_comm_pct"], 15.0)
        if updates["agent_comm_pct"] != _safe_float(booking.agent_comm_pct, 15.0):
            if _is_approver(current_user) and not reason:
                raise HTTPException(
                    status_code=400,
                    detail="Reason for change is required when an Approver overrides Less AGT % (K6).",
                )
    for num_k in ("ncf_comm_pct", "ncf_remit_pct", "promo_discount_value"):
        if num_k in updates and updates[num_k] is None:
            updates[num_k] = 100.0 if num_k == "ncf_remit_pct" else 0.0

    if "sheet_id" in updates and updates["sheet_id"] != booking.sheet_id:
        new_sheet = db.query(PaymentSheet).filter(PaymentSheet.id == updates["sheet_id"]).first()
        if not new_sheet:
            raise HTTPException(status_code=404, detail="Target payment sheet not found")
        assert_owned_access(new_sheet, current_user, "target payment sheet")
        booking.sheet_name = new_sheet.name
        rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        for r in rows:
            r.sheet_id = new_sheet.id

    financial_diffs: List[str] = []
    for k, v in updates.items():
        old_val = getattr(booking, k)
        if str(old_val) != str(v):
            if k == "agent_comm_pct":
                _log_agt_override(
                    db, booking.code, booking.code, "Booking", _safe_float(old_val, 15.0), _safe_float(v, 15.0), current_user, reason or "Booking commission rate update"
                )
            else:
                db.add(
                    FieldChangeLog(
                        entity_type="Booking",
                        entity_id=booking.code,
                        field_name=k,
                        old_value=str(old_val),
                        new_value=str(v),
                        orig_pdf_value=_orig_pdf_booking_val(booking, k),
                        changed_by=current_user.name,
                        changed_at=now_stamp(),
                        reason=reason,
                    )
                )
            if k in BOOKING_FINANCIAL_FIELDS:
                financial_diffs.append(f"{k}: {old_val} -> {v}")
            setattr(booking, k, v)
    if payload.agent_comm_pct is not None:
        rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        for r in rows:
            r.agent_comm_pct = payload.agent_comm_pct

    _trigger_reapproval_if_needed(db, booking, was_approved, financial_diffs, current_user)
    rows_after = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.booking_code == booking.code)
        .order_by(BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    booking.corrected_values_json = build_corrected_values_snapshot(booking, rows_after)

    recompute_sheet_totals(db, booking.sheet_id)
    if old_sheet_id != booking.sheet_id:
        recompute_sheet_totals(db, old_sheet_id)

    log_audit(db, current_user.name, "Booking", "Booking Updated", f"Edited fields on {booking.code}")
    db.commit()
    db.refresh(booking)
    return booking



@router.put("/{code}/full", response_model=BookingOut)
def save_booking_full(
    code: str,
    payload: BookingFullUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Save booking metadata, variable commission %, dynamic promo, sheet ROE, all passengers, and V0.1 snapshots/audits."""
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    old_sheet_id = booking.sheet_id
    was_approved = booking.status == "Approved"
    reason = (payload.change_reason or "").strip()
    updates = payload.model_dump(exclude_unset=True, exclude={"passengers_list", "sheet_roe", "ncf_per_pax", "change_reason"})

    # Default omitted/null numeric booking fields safely so blank inputs never crash
    if "agent_comm_pct" in updates:
        updates["agent_comm_pct"] = _safe_float(updates["agent_comm_pct"], 15.0)
    if "promo_discount_value" in updates:
        updates["promo_discount_value"] = _safe_float(updates["promo_discount_value"], 0.0)
    if "ncf_comm_pct" in updates:
        updates["ncf_comm_pct"] = _safe_float(updates["ncf_comm_pct"], 0.0)
    if "ncf_remit_pct" in updates:
        updates["ncf_remit_pct"] = _safe_float(updates["ncf_remit_pct"], 100.0)
    if "internal_roe" in updates:
        updates["internal_roe"] = _safe_float(updates["internal_roe"], 60.0)

    effective_booking_comm = _safe_float(updates.get("agent_comm_pct", booking.agent_comm_pct), 15.0)

    existing_rows_check = {
        r.id: r
        for r in db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
    }

    # Check if Approver modified K6 (on booking or any passenger) -> require Reason
    k6_changed = False
    if "agent_comm_pct" in updates and _safe_float(updates["agent_comm_pct"], 15.0) != _safe_float(booking.agent_comm_pct, 15.0):
        k6_changed = True
    for item in payload.passengers_list or []:
        if item.id and item.id in existing_rows_check:
            old_r = existing_rows_check[item.id]
            new_pct = _safe_float(item.agent_comm_pct, effective_booking_comm)
            if new_pct != _safe_float(old_r.agent_comm_pct, 15.0):
                k6_changed = True
                break

    if k6_changed and _is_approver(current_user) and not reason:
        raise HTTPException(
            status_code=400,
            detail="Reason for change is required when an Approver overrides Less AGT % (K6).",
        )

    if "sheet_id" in updates and updates["sheet_id"] != booking.sheet_id:
        new_sheet = db.query(PaymentSheet).filter(PaymentSheet.id == updates["sheet_id"]).first()
        if not new_sheet:
            raise HTTPException(status_code=404, detail="Target payment sheet not found")
        assert_owned_access(new_sheet, current_user, "target payment sheet")
        booking.sheet_name = new_sheet.name

    financial_diffs: List[str] = []
    for k, v in updates.items():
        old_val = getattr(booking, k)
        if str(old_val) != str(v):
            if k == "agent_comm_pct":
                _log_agt_override(
                    db, booking.code, booking.code, "Booking", _safe_float(old_val, 15.0), _safe_float(v, 15.0), current_user, reason or "Booking commission rate update"
                )
            else:
                db.add(
                    FieldChangeLog(
                        entity_type="Booking",
                        entity_id=booking.code,
                        field_name=k,
                        old_value=str(old_val),
                        new_value=str(v),
                        orig_pdf_value=_orig_pdf_booking_val(booking, k),
                        changed_by=current_user.name,
                        changed_at=now_stamp(),
                        reason=reason,
                    )
                )
            if k in BOOKING_FINANCIAL_FIELDS:
                financial_diffs.append(f"{k}: {old_val} -> {v}")
            setattr(booking, k, v)

    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == booking.sheet_id).first()
    if payload.sheet_roe is not None and sheet and float(payload.sheet_roe) > 0:
        old_roe = str(sheet.roe)
        new_roe = float(payload.sheet_roe)
        if old_roe != str(new_roe):
            sheet.roe = new_roe
            db.add(
                FieldChangeLog(
                    entity_type="PaymentSheet",
                    entity_id=sheet.id,
                    field_name="roe",
                    old_value=old_roe,
                    new_value=str(new_roe),
                    changed_by=current_user.name,
                    changed_at=now_stamp(),
                    reason=reason,
                )
            )

    if payload.passengers_list is not None:
        keep_ids = set()
        for idx, item in enumerate(payload.passengers_list, start=1):
            row = existing_rows_check.get(item.id) if item.id else None
            if row:
                keep_ids.add(row.id)
                new_pct = _safe_float(item.agent_comm_pct, effective_booking_comm)
                ncf_val = _safe_float(payload.ncf_per_pax, _safe_float(item.ncf_amount, 0.0)) if payload.ncf_per_pax is not None else _safe_float(item.ncf_amount, 0.0)
                field_updates = {
                    "cruise_rate": _safe_float(item.cruise_rate, 0.0),
                    "fcc_goodwill": _safe_float(item.fcc_goodwill, 0.0),
                    "agent_comm_pct": new_pct,
                    "cfw": _safe_float(item.cfw, 0.0),
                    "trfs": _safe_float(item.trfs, 0.0),
                    "pckgs": _safe_float(item.pckgs, 0.0),
                    "flight_choice": _safe_float(item.flight_choice, 0.0),
                    "air_fees": _safe_float(item.air_fees, 0.0),
                    "special_services": _safe_float(item.special_services, 0.0),
                    "port_expenses": _safe_float(item.port_expenses, 0.0),
                    "ncf_amount": ncf_val,
                    "govt_taxes": _safe_float(item.govt_taxes, 0.0),
                }
                for fk, fv in field_updates.items():
                    old_fv = float(getattr(row, fk) or 0.0)
                    if old_fv != fv:
                        financial_diffs.append(f"{row.full_name} {fk}: {old_fv} -> {fv}")
                        if fk == "agent_comm_pct":
                            _log_agt_override(
                                db, booking.code, f"{booking.code}:{row.id}", "BookingPassenger", old_fv, fv, current_user, reason or "Passenger K6 rate update"
                            )
                        else:
                            db.add(
                                FieldChangeLog(
                                    entity_type="BookingPassenger",
                                    entity_id=f"{booking.code}:{row.id}",
                                    field_name=fk,
                                    old_value=str(old_fv),
                                    new_value=str(fv),
                                    orig_pdf_value=_orig_pdf_pax_val(row, fk),
                                    changed_by=current_user.name,
                                    changed_at=now_stamp(),
                                    reason=reason,
                                )
                            )

                new_full_name = _compose_pax_full_name(item.full_name, item.title, item.last_name, item.first_middle_name, idx)
                for txt_k, txt_v in (
                    ("full_name", new_full_name),
                    ("dob", item.dob),
                    ("address", item.address),
                    ("email", item.email),
                    ("phone", item.phone),
                ):
                    old_tv = str(getattr(row, txt_k) or "")
                    if old_tv != str(txt_v or ""):
                        db.add(
                            FieldChangeLog(
                                entity_type="BookingPassenger",
                                entity_id=f"{booking.code}:{row.id}",
                                field_name=txt_k,
                                old_value=old_tv,
                                new_value=str(txt_v or ""),
                                orig_pdf_value=_orig_pdf_pax_val(row, txt_k),
                                changed_by=current_user.name,
                                changed_at=now_stamp(),
                                reason=reason,
                            )
                        )

                row.sheet_id = booking.sheet_id
                row.sort_order = idx
                row.full_name = new_full_name
                row.title = (item.title or "").strip().upper()
                row.last_name = (item.last_name or "").strip().upper()
                row.first_middle_name = (item.first_middle_name or "").strip().upper()
                row.age_group = item.age_group
                row.dob = item.dob
                row.address = item.address
                row.email = item.email
                row.phone = item.phone
                row.member_number = item.member_number
                row.polar_opt = item.polar_opt
                row.stateroom_type = item.stateroom_type or booking.stateroom_type or booking.cabin
                row.visa_ready = item.visa_ready
                row.cruise_rate = field_updates["cruise_rate"]
                row.fcc_goodwill = field_updates["fcc_goodwill"]
                row.agent_comm_pct = field_updates["agent_comm_pct"]
                row.cfw = field_updates["cfw"]
                row.trfs = field_updates["trfs"]
                row.pckgs = field_updates["pckgs"]
                row.flight_choice = field_updates["flight_choice"]
                row.air_fees = field_updates["air_fees"]
                row.special_services = field_updates["special_services"]
                row.port_expenses = field_updates["port_expenses"]
                row.ncf_amount = field_updates["ncf_amount"]
                row.govt_taxes = field_updates["govt_taxes"]
                if item.raw_govt_taxes or item.raw_req_cruise_fees:
                    row.raw_govt_taxes = _safe_float(item.raw_govt_taxes, 0.0)
                    row.raw_req_cruise_fees = _safe_float(item.raw_req_cruise_fees, 0.0)
                row.dep_fcd = _negate_payment(item.dep_fcd)
                row.full_paid = _negate_payment(item.full_paid)
                row.onboard_credit = float(item.onboard_credit or 0.0)
            else:
                new_pct = _safe_float(item.agent_comm_pct, effective_booking_comm)
                ncf_val = _safe_float(payload.ncf_per_pax, _safe_float(item.ncf_amount, 0.0)) if payload.ncf_per_pax is not None else _safe_float(item.ncf_amount, 0.0)
                new_full_name = _compose_pax_full_name(item.full_name, item.title, item.last_name, item.first_middle_name, idx)
                financial_diffs.append(f"Added passenger {new_full_name}")
                new_row = BookingPassenger(
                    booking_code=booking.code,
                    sheet_id=booking.sheet_id,
                    sort_order=idx,
                    full_name=new_full_name,
                    title=(item.title or "").strip().upper(),
                    last_name=(item.last_name or "").strip().upper(),
                    first_middle_name=(item.first_middle_name or "").strip().upper(),
                    age_group=item.age_group,
                    dob=item.dob,
                    address=item.address,
                    email=item.email,
                    phone=item.phone,
                    member_number=item.member_number,
                    polar_opt=item.polar_opt,
                    stateroom_type=item.stateroom_type or booking.stateroom_type or booking.cabin,
                    bkg_date=booking.issue_date or now_stamp()[:10],
                    visa_ready=item.visa_ready,
                    cruise_rate=_safe_float(item.cruise_rate, 0.0),
                    base_fare=_safe_float(item.cruise_rate, 0.0),
                    fcc_goodwill=_safe_float(item.fcc_goodwill, 0.0),
                    agent_comm_pct=new_pct,
                    cfw=_safe_float(item.cfw, 0.0),
                    trfs=_safe_float(item.trfs, 0.0),
                    pckgs=_safe_float(item.pckgs, 0.0),
                    flight_choice=_safe_float(item.flight_choice, 0.0),
                    air_fees=_safe_float(item.air_fees, 0.0),
                    special_services=_safe_float(item.special_services, 0.0),
                    port_expenses=_safe_float(item.port_expenses, 0.0),
                    ncf_amount=ncf_val,
                    govt_taxes=_safe_float(item.govt_taxes, 0.0),
                    raw_govt_taxes=_safe_float(item.raw_govt_taxes, 0.0),
                    raw_req_cruise_fees=_safe_float(item.raw_req_cruise_fees, 0.0),
                    dep_fcd=_negate_payment(item.dep_fcd),
                    full_paid=_negate_payment(item.full_paid),
                    onboard_credit=_safe_float(item.onboard_credit, 0.0),
                )
                db.add(new_row)

        for rid, old_row in existing_rows_check.items():
            if rid not in keep_ids:
                financial_diffs.append(f"Removed passenger {old_row.full_name}")
                db.delete(old_row)
        db.flush()

    _trigger_reapproval_if_needed(db, booking, was_approved, financial_diffs, current_user)
    rows_after = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.booking_code == booking.code)
        .order_by(BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    booking.corrected_values_json = build_corrected_values_snapshot(booking, rows_after)

    recompute_sheet_totals(db, booking.sheet_id)
    if old_sheet_id != booking.sheet_id:
        recompute_sheet_totals(db, old_sheet_id)

    log_audit(
        db,
        current_user.name,
        "Booking",
        "Saved Full Booking & Passengers",
        f"Saved {booking.code} ({booking.pax} pax, Comm {booking.agent_comm_pct}%, Promo '{booking.promo_code}')",
    )
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/{code}/submit-approval", response_model=BookingOut)
def submit_booking_for_approval(
    code: str,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Submit a calculated booking to Approver review (Pending Approver)."""
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")
    old_status = booking.status
    booking.status = "Pending Approver"
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="status",
            old_value=old_status,
            new_value="Pending Approver",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason="Submitted from 3-Step Booking Wizard for Approver review",
        )
    )
    push_notification(
        db,
        category="Approvals",
        title=f"Booking {booking.code} Pending Approval",
        message=f"{current_user.name} submitted {booking.code} ({booking.handling_agent or booking.sheet_name}) for review.",
        action_label="Review Approval",
        action_type="tab",
        action_target="approvals",
    )
    log_audit(db, current_user.name, "Approval", "Booking Submitted", f"Submitted {booking.code} for approval (was {old_status})")
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/{code}/approve", response_model=BookingOut)
def approve_booking(
    code: str,
    current_user: User = Depends(require_roles(["Approver"])),
    db: Session = Depends(get_db),
):
    """Approve an Open, Pending Approver, or Pending Re-Approval booking and forward to Finance."""
    from app.models import PaymentRequest

    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    old_status = booking.status
    booking.status = "Approved"

    pending_prs = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.booking_code == booking.code, PaymentRequest.status == "Pending")
        .all()
    )
    for pr in pending_prs:
        pr.status = "Approved · To Post"
        pr.approved_by = current_user.name

    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="status",
            old_value=old_status,
            new_value="Approved",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason="Approver sign-off — routed to Finance Dashboard",
        )
    )
    push_notification(
        db,
        category="Payments",
        title=f"Booking {booking.code} Approved",
        message=f"{booking.code} approved by {current_user.name} and sent to Finance Dashboard.",
        action_label="Open Finance",
        action_type="tab",
        action_target="finance",
    )
    log_audit(db, current_user.name, "Approval", "Booking Approved", f"Approved booking {booking.code} (was {old_status})")
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/{code}/reject", response_model=BookingOut)
def reject_booking(
    code: str,
    payload: RejectPaymentRequest,
    current_user: User = Depends(require_roles(["Approver"])),
    db: Session = Depends(get_db),
):
    """Reject a booking back to the agent with a required revision reason."""
    from app.models import PaymentRequest

    reason = (payload.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Rejection reason is required.")
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    old_status = booking.status
    booking.status = "Rejected (Needs Revision)"

    pending_prs = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.booking_code == booking.code, PaymentRequest.status == "Pending")
        .all()
    )
    for pr in pending_prs:
        pr.status = "Rejected"
        pr.reject_reason = reason
        pr.approved_by = current_user.name

    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=booking.code,
            field_name="status",
            old_value=old_status,
            new_value="Rejected (Needs Revision)",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=reason,
        )
    )
    push_notification(
        db,
        category="Approvals",
        title=f"Booking {booking.code} Rejected",
        message=f"{current_user.name} requested revision: {reason}",
        action_label="Review Booking",
        action_type="tab",
        action_target="bookings",
    )
    log_audit(db, current_user.name, "Approval", "Booking Rejected", f"Rejected {booking.code}: {reason}")
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/{code}/passengers", response_model=BookingPassengerOut)
def add_passenger_to_booking(
    code: str,
    full_name: str = Query("NEW PASSENGER"),
    cruise_rate: float = Query(0.0),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == booking.sheet_id).first()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    existing = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).count()

    pax = BookingPassenger(
        booking_code=booking.code,
        sheet_id=booking.sheet_id,
        sort_order=existing + 1,
        full_name=full_name.strip().upper(),
        stateroom_type=booking.cabin,
        bkg_date=booking.issue_date or now_stamp()[:10],
        cruise_rate=cruise_rate,
        base_fare=cruise_rate,
        agent_comm_pct=booking.agent_comm_pct,
    )
    recompute_passenger(pax, settings, sheet, booking)
    db.add(pax)
    db.flush()
    recompute_sheet_totals(db, booking.sheet_id)
    log_audit(db, current_user.name, "Booking", "Passenger Added", f"Added {pax.full_name} to {booking.code}")
    db.commit()
    db.refresh(pax)
    return pax


@router.delete("/passengers/{pax_id}")
def delete_passenger_row(
    pax_id: int,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    pax = db.query(BookingPassenger).filter(BookingPassenger.id == pax_id).first()
    if not pax:
        raise HTTPException(status_code=404, detail="Passenger row not found")
    booking = db.query(Booking).filter(Booking.code == pax.booking_code).first()
    if booking:
        assert_owned_access(booking, current_user, "booking")
    sheet_id = pax.sheet_id
    name = pax.full_name
    code_up = pax.booking_code
    db.delete(pax)
    db.flush()
    recompute_sheet_totals(db, sheet_id)
    log_audit(db, current_user.name, "Booking", "Passenger Removed", f"Removed {name} from {code_up}")
    db.commit()
    return {"deleted": True, "booking_code": code_up}


@router.patch("/passengers/{pax_id}", response_model=BookingPassengerOut)
def update_passenger_row(
    pax_id: int,
    payload: BookingPassengerUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    pax = db.query(BookingPassenger).filter(BookingPassenger.id == pax_id).first()
    if not pax:
        raise HTTPException(status_code=404, detail="Passenger row not found")

    booking = db.query(Booking).filter(Booking.code == pax.booking_code).first()
    if booking:
        assert_owned_access(booking, current_user, "booking")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == pax.sheet_id).first()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    was_approved = bool(booking and booking.status == "Approved")
    reason = (payload.change_reason or "").strip()
    updates = payload.model_dump(exclude_unset=True, exclude={"change_reason"})

    if "agent_comm_pct" in updates:
        updates["agent_comm_pct"] = _safe_float(updates["agent_comm_pct"], 15.0)
        if updates["agent_comm_pct"] != _safe_float(pax.agent_comm_pct, 15.0):
            if _is_approver(current_user) and not reason:
                raise HTTPException(
                    status_code=400,
                    detail="Reason for change is required when an Approver overrides Less AGT % (K6).",
                )

    financial_diffs: List[str] = []
    for k, v in updates.items():
        if v is None and k in PAX_FINANCIAL_FIELDS | {"dep_fcd", "full_paid", "onboard_credit"}:
            v = 0.0
        if k in ("dep_fcd", "full_paid"):
            v = _negate_payment(v)
        old_val = getattr(pax, k)
        if str(old_val) != str(v):
            if k == "agent_comm_pct":
                _log_agt_override(
                    db, pax.booking_code, f"{pax.booking_code}:{pax.id}", "BookingPassenger", _safe_float(old_val, 15.0), _safe_float(v, 15.0), current_user, reason or "Passenger K6 rate update"
                )
            else:
                db.add(
                    FieldChangeLog(
                        entity_type="BookingPassenger",
                        entity_id=f"{pax.booking_code}:{pax.id}",
                        field_name=k,
                        old_value=str(old_val),
                        new_value=str(v),
                        changed_by=current_user.name,
                        changed_at=now_stamp(),
                        reason=reason,
                    )
                )
            if k in PAX_FINANCIAL_FIELDS:
                financial_diffs.append(f"{pax.full_name} {k}: {old_val} -> {v}")
            setattr(pax, k, v)

    if booking:
        _trigger_reapproval_if_needed(db, booking, was_approved, financial_diffs, current_user)
        rows_after = (
            db.query(BookingPassenger)
            .filter(BookingPassenger.booking_code == booking.code)
            .order_by(BookingPassenger.sort_order, BookingPassenger.id)
            .all()
        )
        booking.corrected_values_json = build_corrected_values_snapshot(booking, rows_after)

    recompute_passenger(pax, settings, sheet, booking)
    recompute_sheet_totals(db, pax.sheet_id)
    log_audit(
        db,
        current_user.name,
        "Pricing",
        "Passenger Pricing Updated",
        f"Updated {pax.full_name} ({pax.booking_code}) -> Total Due ${pax.total_due:,.2f}, GSA Rev ${pax.gsa_rev:,.2f}",
    )
    db.commit()
    db.refresh(pax)
    return pax


def _create_passengers_for_booking(
    db: Session,
    booking: Booking,
    sheet: PaymentSheet,
    settings: SystemSettings,
    passenger_items: Optional[List[dict]] = None,
    amount_received: float = 0.0,
    ncf_per_pax: float = 0.0,
):
    ncf_rate = db.query(NcfRate).filter(NcfRate.voyage == sheet.voyage).first()
    default_ncf = float(ncf_per_pax) if ncf_per_pax and ncf_per_pax > 0 else (ncf_rate.ncf_usd if ncf_rate else 0.0)

    items = passenger_items or []
    if not items:
        names = [n.strip() for n in booking.passengers.split(";") if n.strip()]
        if not names:
            names = [f"GUEST {i+1}" for i in range(max(1, booking.pax))]
        per_fare = round(booking.total_due / len(names), 2) if names else booking.total_due
        items = [
            {
                "full_name": nm,
                "age_group": "Adult",
                "cruise_rate": per_fare,
                "base_fare": per_fare,
                "raw_govt_taxes": 0.0,
                "raw_req_cruise_fees": 0.0,
                "port_expenses": default_ncf,
                "govt_taxes": 0.0,
                "princess_total_fare": per_fare,
                "onboard_credit": 0.0,
            }
            for nm in names
        ]

    per_dep = -round(amount_received / len(items), 2) if amount_received > 0 and items else 0.0
    created_rows: List[BookingPassenger] = []
    for idx, item in enumerate(items, start=1):
        base_fare = float(item.get("base_fare", item.get("cruise_rate", 0.0)) or 0.0)
        raw_taxes = float(item.get("raw_govt_taxes", 0.0) or 0.0)
        raw_fees = float(item.get("raw_req_cruise_fees", 0.0) or 0.0)
        taxes_plus_fees = float(item.get("govt_taxes", round(raw_taxes + raw_fees, 2)) or 0.0)
        explicit_port = float(item.get("port_expenses", 0.0) or 0.0)
        port_exp = explicit_port if explicit_port > 0 else (ncf_rate.ncf_usd if ncf_rate else 0.0)
        ncf_val = float(item.get("ncf_amount", 0.0) or 0.0)
        if ncf_per_pax and float(ncf_per_pax) > 0:
            ncf_val = float(ncf_per_pax)
        princess_tot = float(item.get("princess_total_fare", round(base_fare + taxes_plus_fees, 2)) or 0.0)
        dep_val = _negate_payment(item.get("dep_fcd", per_dep))
        full_nm = str(item.get("full_name", f"GUEST {idx}")).upper()
        row = BookingPassenger(
            booking_code=booking.code,
            sheet_id=sheet.id,
            sort_order=idx,
            full_name=full_nm,
            title=str(item.get("title", "")).upper(),
            last_name=str(item.get("last_name", "")).upper(),
            first_middle_name=str(item.get("first_middle_name", "")).upper(),
            orig_full_name=full_nm,
            age_group=item.get("age_group", "Adult"),
            stateroom_type=booking.cabin,
            bkg_date=booking.issue_date or now_stamp()[:10],
            cruise_rate=base_fare,
            base_fare=base_fare,
            agent_comm_pct=15.0 if booking.agent_comm_pct is None else booking.agent_comm_pct,
            port_expenses=port_exp,
            ncf_amount=ncf_val,
            govt_taxes=taxes_plus_fees,
            raw_govt_taxes=raw_taxes,
            raw_req_cruise_fees=raw_fees,
            princess_total_fare=princess_tot,
            dep_fcd=dep_val,
            onboard_credit=float(item.get("onboard_credit", 0.0) or 0.0),
            orig_cruise_rate=base_fare,
            orig_port_expenses=port_exp,
            orig_govt_taxes=taxes_plus_fees,
        )
        recompute_passenger(row, settings, sheet, booking)
        db.add(row)
        created_rows.append(row)
    db.flush()
    booking.corrected_values_json = build_corrected_values_snapshot(booking, created_rows)
    if amount_received > 0 and db.query(BookingCpiPayment).filter(BookingCpiPayment.booking_code == booking.code).count() == 0:
        db.add(
            BookingCpiPayment(
                booking_code=booking.code,
                pay_date=booking.issue_date or now_stamp()[:10],
                description="Deposit Payment (PDF Initial Receipt)",
                mode_of_payment="FCD",
                amount_usd=round(float(amount_received), 2),
            )
        )
        db.flush()


@router.post("", response_model=BookingOut)
def create_booking(
    payload: BookingCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    if db.query(Booking).filter(Booking.code == code).first():
        raise HTTPException(status_code=400, detail=f"Booking {code} already exists")
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == payload.sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Payment sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    booking = Booking(
        code=code,
        source=payload.source,
        sheet_id=sheet.id,
        sheet_name=sheet.name,
        voyage=sheet.voyage,
        sailing=sheet.sailing_date,
        sailing_dt=sheet.sailing_dt,
        ship=sheet.ship,
        cabin=payload.cabin.strip(),
        passengers=payload.passengers.strip().upper(),
        pax=payload.pax,
        agent_comm_pct=payload.agent_comm_pct,
        promo_code=payload.promo_code,
        promo_discount_type=payload.promo_discount_type,
        promo_discount_value=payload.promo_discount_value,
        promo_terms=payload.promo_terms,
        total_due=payload.total_due,
        paid=0.0,
        balance=payload.total_due,
        due_date=sheet.full_payment_due,
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Open",
        visa_ready=0,
        visa_total=payload.pax,
        cancelled=False,
        owner_agent=current_user.username,
        created_by_user_id=current_user.id,
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(db, booking, sheet, settings, payload.passenger_items, ncf_per_pax=payload.ncf_per_pax)
    recompute_sheet_totals(db, sheet.id)
    log_audit(db, current_user.name, "Booking", "Booking Created", f"Added {code} to {sheet.name}")
    db.commit()
    db.refresh(booking)
    return booking



def _import_single_pdf_booking(
    db: Session,
    raw_bytes: bytes,
    filename: str,
    pdf_url: str,
    source: str,
    sheet_id: str,
    agent_comm_pct: float,
    ncf_per_pax: float,
    travel_agency: str,
    current_user: User,
    settings: SystemSettings,
) -> Booking:
    parsed = parse_princess_confirmation_pdf(raw_bytes, filename or "confirmation.pdf")
    code_up = (parsed.get("code") or "MK9P2L").strip().upper()
    if db.query(Booking).filter(Booking.code == code_up).first():
        raise HTTPException(
            status_code=400,
            detail=f"Booking {code_up} already exists. Open it in Booking Management to edit.",
        )

    agency_override = (travel_agency or "").strip()
    sheet = _resolve_or_create_sheet(
        db,
        sheet_id,
        parsed,
        settings,
        code_up,
        current_user,
        travel_agency_override=agency_override,
    )
    amount_received = float(parsed.get("amount_received") or 0.0)
    pax_items = parsed.get("passenger_items") or []
    effective_agency = agency_override or parsed.get("handling_agent") or sheet.name

    booking = Booking(
        code=code_up,
        source=source,
        sheet_id=sheet.id,
        sheet_name=sheet.name,
        group_code=parsed.get("group_code", "TN0 / Cruise Professionals Inc"),
        issue_date=parsed.get("issue_date", now_stamp()[:10]),
        voyage=parsed.get("voyage") or sheet.voyage,
        sailing=parsed.get("sailing") or sheet.sailing_date,
        sailing_dt=sheet.sailing_dt,
        embarkation=parsed.get("embarkation", ""),
        disembarkation=parsed.get("disembarkation", ""),
        ship=parsed.get("ship") or sheet.ship,
        cabin=parsed.get("cabin") or "TBA",
        stateroom_type=(parsed.get("cabin") or "").split("/")[0].strip(),
        handling_agent=effective_agency,
        beds=parsed.get("beds", ""),
        deck_group=parsed.get("deck_group", ""),
        ship_zone=parsed.get("ship_zone", ""),
        passengers=parsed.get("passengers") or "PASSENGER",
        pax=len(pax_items) or 1,
        agent_comm_pct=agent_comm_pct if source == "Agent" else 0.0,
        total_due=float(parsed.get("total_due") or 0.0),
        paid=amount_received,
        balance=max(0.0, float(parsed.get("total_due") or 0.0) - amount_received),
        due_date="",
        deposit_due_date="",
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Deposited" if amount_received > 0 else "Open",
        visa_ready=0,
        visa_total=len(pax_items) or 1,
        cancelled=False,
        confirmation_pdf_url=pdf_url,
        cancellations_json=STANDARD_CPI_CANCELLATION_JSON,
        itinerary_json=json.dumps(parsed.get("itinerary", [])),
        checklist_json=STANDARD_CPI_CHECKLIST_JSON,
        internal_roe=60.0,
        original_extracted_json=json.dumps(parsed),
        owner_agent=current_user.username,
        created_by_user_id=current_user.id,
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(
        db,
        booking,
        sheet,
        settings,
        pax_items,
        amount_received=amount_received,
        ncf_per_pax=ncf_per_pax,
    )
    recompute_sheet_totals(db, sheet.id)

    log_audit(
        db,
        current_user.name,
        "Booking",
        "Auto-Imported from PDF",
        f"Auto-fetched {code_up} ({len(pax_items)} pax, Agency '{effective_agency}') from {filename} into {sheet.name}",
    )
    return booking


@router.post("/auto-import-pdf", response_model=BookingOut)
async def auto_import_booking_from_pdf(
    file: UploadFile = File(...),
    source: str = Form("Agent"),
    sheet_id: str = Form("AUTO"),
    travel_agency: str = Form(""),
    agent_comm_pct: float = Form(15.0),
    ncf_per_pax: float = Form(0.0),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Upload a Princess Booking Confirmation PDF, auto-fetch all details, auto-match/create sheet, and create booking."""
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    pdf_url, raw_bytes = await save_uploaded_file(file, subfolder="confirmations")
    booking = _import_single_pdf_booking(
        db=db,
        raw_bytes=raw_bytes,
        filename=file.filename or "confirmation.pdf",
        pdf_url=pdf_url,
        source=source,
        sheet_id=sheet_id,
        agent_comm_pct=agent_comm_pct,
        ncf_per_pax=ncf_per_pax,
        travel_agency=travel_agency,
        current_user=current_user,
        settings=settings,
    )
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/auto-import-batch")
async def auto_import_bookings_batch(
    files: List[UploadFile] = File(...),
    source: str = Form("Agent"),
    sheet_id: str = Form("AUTO"),
    travel_agency: str = Form(""),
    agent_comm_pct: float = Form(15.0),
    ncf_per_pax: float = Form(0.0),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Batch upload and parse multiple Princess Confirmation PDFs at once."""
    if not files:
        raise HTTPException(status_code=400, detail="Please select at least one PDF file.")
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    results = []
    created_count = 0
    failed_count = 0

    for up in files:
        fname = up.filename or "confirmation.pdf"
        try:
            pdf_url, raw_bytes = await save_uploaded_file(up, subfolder="confirmations")
            booking = _import_single_pdf_booking(
                db=db,
                raw_bytes=raw_bytes,
                filename=fname,
                pdf_url=pdf_url,
                source=source,
                sheet_id=sheet_id,
                agent_comm_pct=agent_comm_pct,
                ncf_per_pax=ncf_per_pax,
                travel_agency=travel_agency,
                current_user=current_user,
                settings=settings,
            )
            db.commit()
            db.refresh(booking)
            created_count += 1
            results.append({
                "filename": fname,
                "booking_code": booking.code,
                "travel_agency": booking.handling_agent or booking.sheet_name,
                "pax_count": booking.pax,
                "voyage": booking.voyage,
                "ship": booking.ship,
                "sailing": booking.sailing,
                "status": "Ready",
                "error": None,
                "booking": BookingOut.model_validate(booking).model_dump(by_alias=True),
            })
        except HTTPException as he:
            db.rollback()
            failed_count += 1
            results.append({
                "filename": fname,
                "booking_code": "",
                "travel_agency": travel_agency or "—",
                "pax_count": 0,
                "status": "Error",
                "error": he.detail,
                "booking": None,
            })
        except Exception as ex:
            db.rollback()
            failed_count += 1
            results.append({
                "filename": fname,
                "booking_code": "",
                "travel_agency": travel_agency or "—",
                "pax_count": 0,
                "status": "Error",
                "error": str(ex),
                "booking": None,
            })

    return {
        "created_count": created_count,
        "failed_count": failed_count,
        "items": results,
    }


@router.post("/upload-confirmation", response_model=BookingOut)
async def upload_confirmation(
    code: str = Form(...),
    sheet_id: str = Form("AUTO"),
    travel_agency: str = Form(""),
    cabin: str = Form(...),
    passengers: str = Form(...),
    pax: int = Form(2),
    total_due: float = Form(4800.0),
    amount_received: float = Form(0.0),
    source: str = Form("Agent"),
    agent_comm_pct: float = Form(15.0),
    promo_code: str = Form(""),
    promo_discount_type: str = Form("amount"),
    promo_discount_value: float = Form(0.0),
    promo_terms: str = Form(""),
    ncf_per_pax: float = Form(0.0),
    passenger_items_json: str = Form("[]"),
    cancellations_json: str = Form("[]"),
    file: Optional[UploadFile] = File(None),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    code_up = code.strip().upper()
    if db.query(Booking).filter(Booking.code == code_up).first():
        raise HTTPException(status_code=400, detail=f"Booking {code_up} already exists")
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    pdf_url = None
    parsed_meta = {}
    if file is not None and file.filename:
        pdf_url, raw_bytes = await save_uploaded_file(file, subfolder="confirmations")
        parsed_meta = parse_princess_confirmation_pdf(raw_bytes, file.filename)

    sheet = _resolve_or_create_sheet(db, sheet_id, parsed_meta, settings, code_up, current_user, travel_agency_override=travel_agency)

    try:
        pax_items = json.loads(passenger_items_json) if passenger_items_json else []
    except Exception:
        pax_items = []
    if not pax_items and parsed_meta.get("passenger_items"):
        pax_items = parsed_meta["passenger_items"]

    rec_amt = amount_received or float(parsed_meta.get("amount_received") or 0.0)

    booking = Booking(
        code=code_up,
        source=source,
        sheet_id=sheet.id,
        sheet_name=sheet.name,
        group_code=parsed_meta.get("group_code", "TN0 / Cruise Professionals Inc"),
        issue_date=parsed_meta.get("issue_date", now_stamp()[:10]),
        voyage=parsed_meta.get("voyage") or sheet.voyage,
        sailing=parsed_meta.get("sailing") or sheet.sailing_date,
        sailing_dt=sheet.sailing_dt,
        embarkation=parsed_meta.get("embarkation", ""),
        disembarkation=parsed_meta.get("disembarkation", ""),
        ship=parsed_meta.get("ship") or sheet.ship,
        cabin=cabin.strip(),
        stateroom_type=cabin.strip().split("/")[0].strip(),
        handling_agent=(travel_agency or "").strip() or parsed_meta.get("handling_agent") or sheet.name,
        beds=parsed_meta.get("beds", ""),
        deck_group=parsed_meta.get("deck_group", ""),
        ship_zone=parsed_meta.get("ship_zone", ""),
        passengers=passengers.strip().upper(),
        pax=pax,
        agent_comm_pct=agent_comm_pct,
        promo_code=promo_code,
        promo_discount_type=promo_discount_type,
        promo_discount_value=promo_discount_value,
        promo_terms=promo_terms,
        total_due=total_due,
        paid=rec_amt,
        balance=max(0.0, total_due - rec_amt),
        due_date="",
        deposit_due_date="",
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Deposited" if rec_amt > 0 else "Open",
        visa_ready=0,
        visa_total=pax,
        cancelled=False,
        confirmation_pdf_url=pdf_url,
        cancellations_json=STANDARD_CPI_CANCELLATION_JSON,
        itinerary_json=json.dumps(parsed_meta.get("itinerary", [])),
        checklist_json=STANDARD_CPI_CHECKLIST_JSON,
        internal_roe=60.0,
        original_extracted_json=json.dumps(parsed_meta),
        owner_agent=current_user.username,
        created_by_user_id=current_user.id,
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(db, booking, sheet, settings, pax_items, amount_received=rec_amt, ncf_per_pax=ncf_per_pax)
    recompute_sheet_totals(db, sheet.id)

    log_audit(
        db,
        current_user.name,
        "Booking",
        "Confirmation Uploaded",
        f"Added {code_up} to {sheet.name}" + (f" (PDF: {pdf_url})" if pdf_url else ""),
    )
    db.commit()
    db.refresh(booking)
    return booking



@router.post("/parse-pdf")
async def parse_confirmation_pdf_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
):
    raw = await file.read()
    return parse_princess_confirmation_pdf(raw, file.filename or "confirmation.pdf")


@router.get("/generate-confirmation-pdf")
def download_cpi_confirmation_pdf(
    codes: str = Query(..., description="Comma-separated booking codes, e.g. MD4TMG,MD4TGR"),
    copy_type: str = Query("passenger", regex="^(passenger|agent)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code_list = [c.strip().upper() for c in codes.split(",") if c.strip()]
    bookings = db.query(Booking).filter(Booking.code.in_(code_list)).all()
    if not bookings:
        raise HTTPException(status_code=404, detail="No matching bookings found")
    for b in bookings:
        assert_owned_access(b, current_user, "booking")

    pax_map = {}
    sheet_ids = set()
    for b in bookings:
        sheet_ids.add(b.sheet_id)
        pax_map[b.code] = (
            db.query(BookingPassenger)
            .filter(BookingPassenger.booking_code == b.code)
            .order_by(BookingPassenger.sort_order, BookingPassenger.id)
            .all()
        )
    sheets_by_id = {
        s.id: s for s in db.query(PaymentSheet).filter(PaymentSheet.id.in_(list(sheet_ids))).all()
    }
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    pdf_bytes = generate_confirmation_pdf(bookings, pax_map, settings, copy_type=copy_type, sheets_by_id=sheets_by_id)
    tag = "Agent_Copy" if copy_type == "agent" else "Passenger_Copy"
    fname = f"CPI_{'_'.join(code_list)}_{tag}.pdf"
    event_label = "agent copy generated" if copy_type == "agent" else "passenger copy generated"
    stamp = now_stamp()
    for b in bookings:
        db.add(
            FieldChangeLog(
                entity_type="Booking",
                entity_id=b.code,
                field_name=event_label,
                old_value="",
                new_value=fname,
                orig_pdf_value="",
                changed_by=current_user.name,
                changed_at=stamp,
                reason=f"2-page {copy_type} confirmation PDF exported",
            )
        )
    log_audit(db, current_user.name, "PDF Export", event_label, f"Generated {fname} for {', '.join(code_list)}")
    db.commit()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={fname}"},
    )


@router.patch("/{code}/visa", response_model=BookingOut)
def adjust_visa_ready(
    code: str,
    payload: VisaUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.code == code.upper()).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    new_val = max(0, min(booking.visa_total, booking.visa_ready + payload.delta))
    booking.visa_ready = new_val
    log_audit(
        db,
        current_user.name,
        "Booking",
        "Visa Ready Updated",
        f"{booking.code} Visa Ready set to {booking.visa_ready}/{booking.visa_total}",
    )
    db.commit()
    db.refresh(booking)
    return booking


@router.post("/passengers/{pax_id}/upload-doc", response_model=BookingPassengerOut)
async def upload_passenger_document(
    pax_id: int,
    doc_type: str = Form(...),  # passport | visa
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Upload passport copy or visa copy for a passenger."""
    dtype = doc_type.strip().lower()
    if dtype not in ("passport", "visa"):
        raise HTTPException(status_code=400, detail="doc_type must be 'passport' or 'visa'")
    pax = db.query(BookingPassenger).filter(BookingPassenger.id == pax_id).first()
    if not pax:
        raise HTTPException(status_code=404, detail="Passenger not found")
    booking = db.query(Booking).filter(Booking.code == pax.booking_code).first()
    if booking:
        assert_owned_access(booking, current_user, "booking")

    file_url, _ = await save_uploaded_file(file, subfolder="pax_docs")
    if dtype == "passport":
        pax.passport_url = file_url
    else:
        pax.visa_url = file_url
        pax.visa_ready = True

    if booking:
        all_pax = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        booking.visa_ready = sum(1 for r in all_pax if r.visa_ready)

    db.add(
        FieldChangeLog(
            entity_type="BookingPassenger",
            entity_id=f"{pax.booking_code}:{pax.id}",
            field_name=f"{dtype}_copy",
            old_value="",
            new_value=file.filename or file_url,
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=f"Uploaded {dtype} copy for {pax.full_name}",
        )
    )
    log_audit(db, current_user.name, "Booking", f"{dtype.title()} Uploaded", f"{pax.full_name} ({pax.booking_code})")
    db.commit()
    db.refresh(pax)
    return pax


def _apply_booking_cpi_payment_totals(db: Session, booking: Booking) -> None:
    """Sync BookingCpiPayment rows into passenger DEP/FULL, Sheet totals, and Open/Deposited/Fully Paid status."""
    rows = db.query(BookingCpiPayment).filter(BookingCpiPayment.booking_code == booking.code).all()
    dep_sum = round(sum(r.amount_usd for r in rows if "deposit" in (r.description or "").lower()), 2)
    full_sum = round(sum(r.amount_usd for r in rows if "deposit" not in (r.description or "").lower()), 2)

    pax_rows = (
        db.query(BookingPassenger)
        .filter(BookingPassenger.booking_code == booking.code)
        .order_by(BookingPassenger.sort_order, BookingPassenger.id)
        .all()
    )
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == booking.sheet_id).first()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    if pax_rows:
        n = len(pax_rows)
        rem_dep = dep_sum
        rem_full = full_sum
        for idx, p in enumerate(pax_rows):
            if idx == n - 1:
                p_dep = round(-rem_dep, 2)
                p_full = round(-rem_full, 2)
            else:
                share_dep = round(dep_sum / n, 2)
                share_full = round(full_sum / n, 2)
                rem_dep = round(rem_dep - share_dep, 2)
                rem_full = round(rem_full - share_full, 2)
                p_dep = round(-share_dep, 2)
                p_full = round(-share_full, 2)
            p.dep_fcd = p_dep
            p.full_paid = p_full
            recompute_passenger(p, settings, sheet, booking)
        db.flush()
        recompute_sheet_totals(db, booking.sheet_id)
        db.flush()

    if booking.cancelled:
        booking.status = "Cancelled"
    elif float(booking.balance or 0.0) <= 0.01 and float(booking.paid or 0.0) > 0.0:
        booking.status = "Fully Paid"
        booking.final_payment_paid = True
    elif float(booking.paid or 0.0) > 0.01:
        booking.status = "Deposited"
        booking.deposit_received = True
        booking.final_payment_paid = False
    else:
        booking.status = "Open"
        booking.deposit_received = False
        booking.final_payment_paid = False


@router.get("/{code}/ledgers")
def get_booking_tab_ledgers(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    cpi_rows = db.query(BookingCpiPayment).filter(BookingCpiPayment.booking_code == code_up).order_by(BookingCpiPayment.id).all()
    pclax_rows = db.query(BookingPclaxPayment).filter(BookingPclaxPayment.booking_code == code_up).order_by(BookingPclaxPayment.id).all()
    return {
        "cpi_payments": [BookingCpiPaymentOut.model_validate(r) for r in cpi_rows],
        "pclax_payments": [BookingPclaxPaymentOut.model_validate(r) for r in pclax_rows],
    }


@router.post("/{code}/cpi-payments", response_model=BookingCpiPaymentOut)
def add_booking_cpi_payment(
    code: str,
    payload: BookingCpiPaymentCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    amt = round(float(payload.amount_usd or 0.0), 2)
    row = BookingCpiPayment(
        booking_code=code_up,
        pay_date=payload.pay_date.strip(),
        description=payload.description.strip(),
        mode_of_payment=payload.mode_of_payment.strip(),
        amount_usd=amt,
    )
    db.add(row)
    db.add(
        SheetCpiPayment(
            sheet_id=booking.sheet_id,
            or_number="",
            description=f"{code_up} · {payload.description.strip()} ({payload.mode_of_payment.strip()})",
            pay_date=payload.pay_date.strip(),
            amount_usd=amt,
            entry_type="Manual",
        )
    )
    db.flush()
    _apply_booking_cpi_payment_totals(db, booking)
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=code_up,
            field_name="payment_history_to_cpi",
            old_value="",
            new_value=f"${amt:,.2f} · {payload.description.strip()} ({payload.mode_of_payment.strip()})",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=f"Recorded on {payload.pay_date.strip()} -> status {booking.status}",
        )
    )
    log_audit(db, current_user.name, "Booking Payment", "CPI Payment Added", f"{code_up}: ${amt:,.2f} ({payload.description})")
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{code}/cpi-payments/{row_id}")
def delete_booking_cpi_payment(
    code: str,
    row_id: int,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    row = db.query(BookingCpiPayment).filter(BookingCpiPayment.id == row_id, BookingCpiPayment.booking_code == code_up).first()
    if not row:
        raise HTTPException(status_code=404, detail="Payment row not found")
    db.delete(row)
    db.flush()
    _apply_booking_cpi_payment_totals(db, booking)
    log_audit(db, current_user.name, "Booking Payment", "CPI Payment Deleted", f"{code_up}: removed row #{row_id}")
    db.commit()
    return {"deleted": True, "status": booking.status}


@router.post("/{code}/pclax-payments", response_model=BookingPclaxPaymentOut)
def add_booking_pclax_payment(
    code: str,
    payload: BookingPclaxPaymentCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    amt = round(float(payload.amount_usd or 0.0), 2)
    row = BookingPclaxPayment(
        booking_code=code_up,
        pay_date=payload.pay_date.strip(),
        description=payload.description.strip(),
        mode_of_payment=payload.mode_of_payment.strip(),
        amount_usd=amt,
    )
    db.add(row)
    mode_up = payload.mode_of_payment.upper()
    db.add(
        SheetPrincessPayment(
            sheet_id=booking.sheet_id,
            pay_date=payload.pay_date.strip(),
            booking_code=code_up,
            rmtnce=amt if "WIRE" in mode_up or "BANK" in mode_up or "HOLD" in mode_up else 0.0,
            cc=amt if "CC" in mode_up else 0.0,
            floating=0.0,
            amount=amt,
            notes=f"{payload.description.strip()} ({payload.mode_of_payment.strip()})",
        )
    )
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=code_up,
            field_name="payment_history_to_pclax",
            old_value="",
            new_value=f"${amt:,.2f} · {payload.description.strip()} ({payload.mode_of_payment.strip()})",
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=f"Remitted on {payload.pay_date.strip()}",
        )
    )
    log_audit(db, current_user.name, "PCLAX Remittance", "PCLAX Payment Added", f"{code_up}: ${amt:,.2f} ({payload.mode_of_payment})")
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{code}/pclax-payments/{row_id}")
def delete_booking_pclax_payment(
    code: str,
    row_id: int,
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    row = db.query(BookingPclaxPayment).filter(BookingPclaxPayment.id == row_id, BookingPclaxPayment.booking_code == code_up).first()
    if not row:
        raise HTTPException(status_code=404, detail="Remittance row not found")
    db.delete(row)
    log_audit(db, current_user.name, "PCLAX Remittance", "PCLAX Payment Deleted", f"{code_up}: removed row #{row_id}")
    db.commit()
    return {"deleted": True}


async def _attach_ledger_proof(
    db: Session,
    model_cls,
    ledger_label: str,
    code: str,
    row_id: int,
    file: UploadFile,
    current_user: User,
):
    code_up = code.upper()
    booking = db.query(Booking).filter(Booking.code == code_up).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    assert_owned_access(booking, current_user, "booking")

    row = db.query(model_cls).filter(model_cls.id == row_id, model_cls.booking_code == code_up).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"{ledger_label} payment row not found")

    fname = (file.filename or "").lower()
    if fname and not any(fname.endswith(ext) for ext in (".pdf", ".jpg", ".jpeg", ".png")):
        raise HTTPException(status_code=400, detail="Proof must be a PDF or image (.pdf, .jpg, .jpeg, .png)")

    file_url, _ = await save_uploaded_file(file, subfolder="payment_proofs")
    row.proof_url = file_url
    db.add(
        FieldChangeLog(
            entity_type="Booking",
            entity_id=code_up,
            field_name=f"{ledger_label.lower()}_payment_proof",
            old_value="",
            new_value=file.filename or file_url,
            changed_by=current_user.name,
            changed_at=now_stamp(),
            reason=f"Uploaded {ledger_label} receipt proof for row #{row_id}",
        )
    )
    log_audit(db, current_user.name, "Booking Payment", f"{ledger_label} Proof Uploaded", f"{code_up} row #{row_id}")
    db.commit()
    db.refresh(row)
    return row


@router.post("/{code}/cpi-payments/{row_id}/upload-proof", response_model=BookingCpiPaymentOut)
async def upload_cpi_payment_proof(
    code: str,
    row_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    return await _attach_ledger_proof(db, BookingCpiPayment, "CPI", code, row_id, file, current_user)


@router.post("/{code}/pclax-payments/{row_id}/upload-proof", response_model=BookingPclaxPaymentOut)
async def upload_pclax_payment_proof(
    code: str,
    row_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["Booking Team", "Approver", "Finance"])),
    db: Session = Depends(get_db),
):
    return await _attach_ledger_proof(db, BookingPclaxPayment, "PCLAX", code, row_id, file, current_user)
