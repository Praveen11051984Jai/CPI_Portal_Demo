import json
import re
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.audit import log_audit, now_stamp
from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import (
    Booking,
    BookingPassenger,
    FieldChangeLog,
    NcfRate,
    PaymentSheet,
    SystemSettings,
    User,
)
from app.pdf_generator import generate_confirmation_pdf
from app.pdf_parser import parse_princess_confirmation_pdf
from app.pricing import recompute_passenger, recompute_sheet_totals
from app.schemas import (
    BookingCreate,
    BookingOut,
    BookingPassengerOut,
    BookingPassengerUpdate,
    BookingUpdate,
    FieldChangeLogOut,
    VisaUpdate,
)
from app.storage import save_uploaded_file

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


def _mask_booking_for_finance(b: BookingOut, role: str) -> BookingOut:
    if role == "Finance":
        b.visa_ready = 0
        b.visa_total = 0
    return b


def _resolve_or_create_sheet(
    db: Session,
    sheet_id: str,
    parsed_meta: dict,
    settings: SystemSettings,
    fallback_code: str,
) -> PaymentSheet:
    if sheet_id and sheet_id != "AUTO":
        sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
        if sheet:
            return sheet

    voyage = (parsed_meta.get("voyage") or "V001").strip().upper()
    agent = (parsed_meta.get("handling_agent") or "").strip()
    ship = (parsed_meta.get("ship") or "Princess Cruises").strip()
    sailing = (parsed_meta.get("sailing") or "TBA").strip()
    sailing_iso = parsed_meta.get("sailing_iso") or ""
    sailing_dt = None
    if sailing_iso:
        try:
            sailing_dt = date.fromisoformat(sailing_iso)
        except ValueError:
            sailing_dt = None

    # Match existing sheet by voyage + partial handling agent name
    existing_sheets = db.query(PaymentSheet).filter(PaymentSheet.voyage == voyage).all()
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
        govt_tax_roundoff=settings.govt_taxes_usd,
        full_payment_due=due_date_str,
        due_note=f"in {days_until} days" if days_until >= 0 else f"{abs(days_until)} days overdue",
        is_overdue=days_until < 0,
        days_until_due=days_until,
        status="Open",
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

    old_sheet_id = booking.sheet_id
    updates = payload.model_dump(exclude_unset=True)

    if "sheet_id" in updates and updates["sheet_id"] != booking.sheet_id:
        new_sheet = db.query(PaymentSheet).filter(PaymentSheet.id == updates["sheet_id"]).first()
        if not new_sheet:
            raise HTTPException(status_code=404, detail="Target payment sheet not found")
        booking.sheet_name = new_sheet.name
        rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        for r in rows:
            r.sheet_id = new_sheet.id

    for k, v in updates.items():
        old_val = str(getattr(booking, k))
        if old_val != str(v):
            setattr(booking, k, v)
            db.add(
                FieldChangeLog(
                    entity_type="Booking",
                    entity_id=booking.code,
                    field_name=k,
                    old_value=old_val,
                    new_value=str(v),
                    changed_by=current_user.name,
                    changed_at=now_stamp(),
                )
            )
    if payload.agent_comm_pct is not None:
        rows = db.query(BookingPassenger).filter(BookingPassenger.booking_code == booking.code).all()
        for r in rows:
            r.agent_comm_pct = payload.agent_comm_pct

    recompute_sheet_totals(db, booking.sheet_id)
    if old_sheet_id != booking.sheet_id:
        recompute_sheet_totals(db, old_sheet_id)

    log_audit(db, current_user.name, "Booking", "Booking Updated", f"Edited fields on {booking.code}")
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
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == pax.sheet_id).first()
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    for k, v in payload.model_dump(exclude_unset=True).items():
        old_val = str(getattr(pax, k))
        if old_val != str(v):
            setattr(pax, k, v)
            db.add(
                FieldChangeLog(
                    entity_type="BookingPassenger",
                    entity_id=f"{pax.booking_code}:{pax.id}",
                    field_name=k,
                    old_value=old_val,
                    new_value=str(v),
                    changed_by=current_user.name,
                    changed_at=now_stamp(),
                )
            )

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
):
    ncf_rate = db.query(NcfRate).filter(NcfRate.voyage == sheet.voyage).first()
    default_ncf = ncf_rate.ncf_usd if ncf_rate else 0.0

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
                "port_expenses": default_ncf,
                "govt_taxes": 0.0,
                "onboard_credit": 0.0,
            }
            for nm in names
        ]

    per_dep = -round(amount_received / len(items), 2) if amount_received > 0 and items else 0.0
    for idx, item in enumerate(items, start=1):
        cruise_rate = float(item.get("cruise_rate", 0.0))
        port_exp = float(item.get("port_expenses", default_ncf) or default_ncf)
        govt_tax = float(item.get("govt_taxes", 0.0))
        dep_val = float(item.get("dep_fcd", per_dep))
        row = BookingPassenger(
            booking_code=booking.code,
            sheet_id=sheet.id,
            sort_order=idx,
            full_name=str(item.get("full_name", f"GUEST {idx}")).upper(),
            age_group=item.get("age_group", "Adult"),
            stateroom_type=booking.cabin,
            bkg_date=booking.issue_date or now_stamp()[:10],
            cruise_rate=cruise_rate,
            base_fare=float(item.get("base_fare", cruise_rate)),
            agent_comm_pct=booking.agent_comm_pct,
            port_expenses=port_exp,
            govt_taxes=govt_tax,
            dep_fcd=dep_val,
            onboard_credit=float(item.get("onboard_credit", 0.0)),
            orig_cruise_rate=cruise_rate,
            orig_port_expenses=port_exp,
            orig_govt_taxes=govt_tax,
        )
        recompute_passenger(row, settings, sheet, booking)
        db.add(row)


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
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(db, booking, sheet, settings, payload.passenger_items)
    recompute_sheet_totals(db, sheet.id)
    log_audit(db, current_user.name, "Booking", "Booking Created", f"Added {code} to {sheet.name}")
    db.commit()
    db.refresh(booking)
    return booking


@router.post("/auto-import-pdf", response_model=BookingOut)
async def auto_import_booking_from_pdf(
    file: UploadFile = File(...),
    source: str = Form("Agent"),
    sheet_id: str = Form("AUTO"),
    agent_comm_pct: float = Form(15.0),
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    """Upload a Princess Booking Confirmation PDF, auto-fetch all details, auto-match/create sheet, and create booking."""
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    pdf_url, raw_bytes = await save_uploaded_file(file, subfolder="confirmations")
    parsed = parse_princess_confirmation_pdf(raw_bytes, file.filename or "confirmation.pdf")

    code_up = (parsed.get("code") or "MK9P2L").strip().upper()
    if db.query(Booking).filter(Booking.code == code_up).first():
        raise HTTPException(
            status_code=400,
            detail=f"Booking {code_up} already exists. Open it in Manage Booking to edit.",
        )

    sheet = _resolve_or_create_sheet(db, sheet_id, parsed, settings, code_up)
    amount_received = float(parsed.get("amount_received") or 0.0)
    pax_items = parsed.get("passenger_items") or []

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
        beds=parsed.get("beds", ""),
        deck_group=parsed.get("deck_group", ""),
        ship_zone=parsed.get("ship_zone", ""),
        passengers=parsed.get("passengers") or "PASSENGER",
        pax=len(pax_items) or 1,
        agent_comm_pct=agent_comm_pct if source == "Agent" else 0.0,
        total_due=float(parsed.get("total_due") or 0.0),
        paid=amount_received,
        balance=max(0.0, float(parsed.get("total_due") or 0.0) - amount_received),
        due_date=parsed.get("final_payment_due") or sheet.full_payment_due,
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Deposit paid" if amount_received > 0 else "Open",
        visa_ready=0,
        visa_total=len(pax_items) or 1,
        cancelled=False,
        confirmation_pdf_url=pdf_url,
        cancellations_json=json.dumps(parsed.get("cancellations", [])),
        itinerary_json=json.dumps(parsed.get("itinerary", [])),
        original_extracted_json=json.dumps(parsed),
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(db, booking, sheet, settings, pax_items, amount_received=amount_received)
    recompute_sheet_totals(db, sheet.id)

    log_audit(
        db,
        current_user.name,
        "Booking",
        "Auto-Imported from PDF",
        f"Auto-fetched {code_up} ({len(pax_items)} pax, ${booking.total_due:,.2f}) from {file.filename} into {sheet.name}",
    )
    db.commit()
    db.refresh(booking)
    return booking


@router.post("/upload-confirmation", response_model=BookingOut)
async def upload_confirmation(
    code: str = Form(...),
    sheet_id: str = Form("AUTO"),
    cabin: str = Form(...),
    passengers: str = Form(...),
    pax: int = Form(2),
    total_due: float = Form(4800.0),
    amount_received: float = Form(0.0),
    source: str = Form("Agent"),
    agent_comm_pct: float = Form(15.0),
    promo_code: str = Form(""),
    promo_terms: str = Form(""),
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

    sheet = _resolve_or_create_sheet(db, sheet_id, parsed_meta, settings, code_up)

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
        beds=parsed_meta.get("beds", ""),
        deck_group=parsed_meta.get("deck_group", ""),
        ship_zone=parsed_meta.get("ship_zone", ""),
        passengers=passengers.strip().upper(),
        pax=pax,
        agent_comm_pct=agent_comm_pct,
        promo_code=promo_code,
        promo_terms=promo_terms,
        total_due=total_due,
        paid=rec_amt,
        balance=max(0.0, total_due - rec_amt),
        due_date=parsed_meta.get("final_payment_due") or sheet.full_payment_due,
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Deposit paid" if rec_amt > 0 else "Open",
        visa_ready=0,
        visa_total=pax,
        cancelled=False,
        confirmation_pdf_url=pdf_url,
        cancellations_json=cancellations_json or json.dumps(parsed_meta.get("cancellations", [])),
        itinerary_json=json.dumps(parsed_meta.get("itinerary", [])),
        original_extracted_json=json.dumps(parsed_meta),
    )
    db.add(booking)
    db.flush()
    _create_passengers_for_booking(db, booking, sheet, settings, pax_items, amount_received=rec_amt)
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

    pax_map = {}
    for b in bookings:
        pax_map[b.code] = (
            db.query(BookingPassenger)
            .filter(BookingPassenger.booking_code == b.code)
            .order_by(BookingPassenger.sort_order, BookingPassenger.id)
            .all()
        )
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)
    pdf_bytes = generate_confirmation_pdf(bookings, pax_map, settings, copy_type=copy_type)
    tag = "Agent_Copy" if copy_type == "agent" else "Passenger_Copy"
    fname = f"CPI_{'_'.join(code_list)}_{tag}.pdf"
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
