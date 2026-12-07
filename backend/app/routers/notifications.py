from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Notification, User
from app.schemas import NotificationOut

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=List[NotificationOut])
def list_notifications(
    category: Optional[str] = None,
    unread_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Notification)
    if unread_only:
        query = query.filter(Notification.read.is_(False))
    if category and category not in ("All", "Unread"):
        query = query.filter(Notification.category == category)
    return query.order_by(Notification.created_at.desc()).all()


@router.post("/mark-all-read")
def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).update({Notification.read: True})
    db.commit()
    return {"status": "ok"}


@router.patch("/{notif_id}/toggle-read", response_model=NotificationOut)
def toggle_read(
    notif_id: str,
    mark_read: Optional[bool] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(Notification.id == notif_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.read = (not notif.read) if mark_read is None else mark_read
    db.commit()
    db.refresh(notif)
    return notif
