from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import User, VoyageCabin
from app.schemas import VoyageCabinCreate, VoyageCabinOut, VoyageCabinStatusUpdate

router = APIRouter(prefix="/api/voyages", tags=["voyages"])


@router.get("/cabins", response_model=List[VoyageCabinOut])
def search_voyage_cabins(
    search: Optional[str] = None,
    ship: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    min_berths: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(VoyageCabin)
    if ship and ship != "all":
        query = query.filter(VoyageCabin.ship == ship)
    if category and category != "all":
        query = query.filter(VoyageCabin.category == category)
    if status and status != "all":
        query = query.filter(VoyageCabin.status == status)
    if min_berths:
        query = query.filter(VoyageCabin.max_berths >= min_berths)

    items = query.order_by(VoyageCabin.voyage, VoyageCabin.cabin_number).all()
    if search:
        q = search.strip().lower()
        items = [
            c
            for c in items
            if q in c.voyage.lower()
            or q in c.ship.lower()
            or q in c.destination.lower()
            or q in c.cabin_number.lower()
            or q in c.category.lower()
        ]
    return items


@router.post("/cabins", response_model=VoyageCabinOut)
def add_voyage_cabin(
    payload: VoyageCabinCreate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    cabin = VoyageCabin(**payload.model_dump())
    db.add(cabin)
    log_audit(
        db,
        current_user.name,
        "Voyage",
        "Cabin Added",
        f"Added cabin {cabin.cabin_number} ({cabin.category}) on {cabin.voyage} {cabin.ship}",
    )
    db.commit()
    db.refresh(cabin)
    return cabin


@router.patch("/cabins/{cabin_id}/status", response_model=VoyageCabinOut)
def update_cabin_status(
    cabin_id: int,
    payload: VoyageCabinStatusUpdate,
    current_user: User = Depends(require_roles(["Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    cabin = db.query(VoyageCabin).filter(VoyageCabin.id == cabin_id).first()
    if not cabin:
        raise HTTPException(status_code=404, detail="Cabin not found")
    if payload.status not in ("Available", "Hold", "Booked"):
        raise HTTPException(status_code=400, detail="Status must be Available, Hold, or Booked")
    old = cabin.status
    cabin.status = payload.status
    log_audit(
        db,
        current_user.name,
        "Voyage",
        "Cabin Status Updated",
        f"{cabin.voyage} {cabin.cabin_number}: {old} -> {cabin.status}",
    )
    db.commit()
    db.refresh(cabin)
    return cabin
