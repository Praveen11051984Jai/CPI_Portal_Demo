import random
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.audit import log_audit, now_stamp, push_notification
from app.auth import assert_owned_access, get_current_user, is_agent_user, require_roles
from app.database import get_db
from app.models import Booking, Lead, LeadNote, PaymentSheet, User
from app.schemas import LeadCreate, LeadNoteCreate, LeadOut, LeadStageUpdate

router = APIRouter(prefix="/api/leads", tags=["leads"])

CRM_STAGES = [
    "New Inquiry",
    "Contacted",
    "Quote Sent",
    "Negotiating",
    "Converted",
    "Lost",
]


@router.get("", response_model=List[LeadOut])
def list_leads(
    source: Optional[str] = None,
    rep: Optional[str] = None,
    search: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Lead).options(joinedload(Lead.notes))
    if is_agent_user(current_user):
        query = query.filter(
            (Lead.owner_agent == current_user.username)
            | (Lead.created_by_user_id == current_user.id)
        )
    if source and source != "all":
        query = query.filter(Lead.source == source)
    if rep and rep != "all":
        query = query.filter(Lead.assigned_rep == rep)
    leads = query.order_by(Lead.created_at.desc()).all()
    if search:
        q = search.strip().lower()
        leads = [
            l
            for l in leads
            if q in l.name.lower() or q in l.voyage.lower() or q in l.email.lower()
        ]
    return leads


@router.post("", response_model=LeadOut)
def create_lead(
    payload: LeadCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == payload.sheet_id).first()
    if not sheet:
        raise HTTPException(status_code=404, detail="Target sheet not found")
    assert_owned_access(sheet, current_user, "payment sheet")

    next_num = 101 + db.query(Lead).count()
    lead_id = f"LD-{next_num}"
    while db.query(Lead).filter(Lead.id == lead_id).first():
        next_num += 1
        lead_id = f"LD-{next_num}"

    lead = Lead(
        id=lead_id,
        name=payload.name.strip(),
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        source=payload.source,
        voyage=f"{sheet.voyage} · {sheet.ship}",
        sheet_id=sheet.id,
        pax=payload.pax,
        est_value_usd=payload.est_value_usd,
        next_follow_up=payload.next_follow_up,
        temp=payload.temp,
        stage="New Inquiry",
        assigned_rep=payload.assigned_rep,
        owner_agent=current_user.username,
        created_by_user_id=current_user.id,
    )
    db.add(lead)
    db.add(
        LeadNote(
            lead_id=lead_id,
            date=now_stamp(),
            text="Lead created in CRM.",
            author=current_user.name,
        )
    )
    push_notification(
        db,
        category="Leads",
        title=f"New Lead: {lead.name} (${lead.est_value_usd:,.2f})",
        message=f"Assigned to {lead.assigned_rep}.",
        action_label="Open Lead",
        action_type="lead",
        action_target=lead_id,
    )
    log_audit(
        db,
        current_user.name,
        "CRM",
        "New Lead Added",
        f"Created lead {lead_id} ({lead.name}, ${lead.est_value_usd:,.2f})",
    )
    db.commit()
    db.refresh(lead)
    return db.query(Lead).options(joinedload(Lead.notes)).filter(Lead.id == lead_id).first()


@router.patch("/{lead_id}/stage", response_model=LeadOut)
def update_lead_stage(
    lead_id: str,
    payload: LeadStageUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    if payload.stage not in CRM_STAGES:
        raise HTTPException(status_code=400, detail="Invalid CRM stage")
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    assert_owned_access(lead, current_user, "lead")

    lead.stage = payload.stage
    log_audit(
        db,
        current_user.name,
        "CRM",
        "Lead Stage Updated",
        f"{lead.name} moved to {payload.stage}",
    )
    db.commit()
    return db.query(Lead).options(joinedload(Lead.notes)).filter(Lead.id == lead_id).first()


@router.post("/{lead_id}/notes", response_model=LeadOut)
def add_lead_note(
    lead_id: str,
    payload: LeadNoteCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    assert_owned_access(lead, current_user, "lead")
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Note text cannot be empty")

    db.add(
        LeadNote(
            lead_id=lead_id,
            date=now_stamp(),
            text=payload.text.strip(),
            author=current_user.name,
        )
    )
    log_audit(
        db,
        current_user.name,
        "CRM",
        "Follow-up Note Added",
        f"Logged note on {lead.name}",
    )
    db.commit()
    return db.query(Lead).options(joinedload(Lead.notes)).filter(Lead.id == lead_id).first()


@router.post("/{lead_id}/convert")
def convert_lead_to_booking(
    lead_id: str,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    assert_owned_access(lead, current_user, "lead")
    if lead.stage == "Converted":
        raise HTTPException(status_code=400, detail="Lead is already converted")

    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == lead.sheet_id).first()
    if not sheet:
        sheet = db.query(PaymentSheet).first()
    if not sheet:
        raise HTTPException(status_code=400, detail="No payment sheet available for conversion")

    new_code = f"CP{random.randint(1000, 9999)}"
    while db.query(Booking).filter(Booking.code == new_code).first():
        new_code = f"CP{random.randint(1000, 9999)}"

    lead.stage = "Converted"
    lead.converted_booking_code = new_code

    booking = Booking(
        code=new_code,
        source="Agent" if lead.source == "Travel Agent" else "Direct",
        sheet_id=sheet.id,
        sheet_name=sheet.name,
        voyage=sheet.voyage,
        sailing=sheet.sailing_date,
        sailing_dt=sheet.sailing_dt,
        ship=sheet.ship,
        cabin="BALCONY BA / TBA",
        passengers=lead.name.upper(),
        pax=lead.pax,
        total_due=lead.est_value_usd,
        paid=0.0,
        balance=lead.est_value_usd,
        due_date=sheet.full_payment_due,
        due_note=sheet.due_note,
        is_overdue=sheet.is_overdue,
        status="Open",
        visa_ready=0,
        visa_total=lead.pax,
        cancelled=False,
        owner_agent=lead.owner_agent or current_user.username,
        created_by_user_id=lead.created_by_user_id or current_user.id,
    )
    db.add(booking)

    sheet.bookings_count += 1
    sheet.pax += lead.pax
    sheet.total_due = round(sheet.total_due + lead.est_value_usd, 2)
    sheet.balance = round(sheet.balance + lead.est_value_usd, 2)

    push_notification(
        db,
        category="Leads",
        title=f"Lead Converted: {lead.name} → Booking {new_code}",
        message=f"Added ${lead.est_value_usd:,.2f} ({lead.pax} pax) to {sheet.name}.",
        action_label="View Bookings",
        action_type="tab",
        action_target="bookings",
    )
    log_audit(
        db,
        current_user.name,
        "CRM",
        "Lead Converted to Booking",
        f"Converted {lead.name} into booking {new_code} (${lead.est_value_usd:,.2f})",
    )
    db.commit()
    return {"booking_code": new_code, "lead_id": lead.id, "sheet_id": sheet.id}
