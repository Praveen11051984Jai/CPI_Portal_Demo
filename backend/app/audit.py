from datetime import datetime
from sqlalchemy.orm import Session

from app.models import AuditLog, Notification


def now_stamp() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def log_audit(db: Session, user_name: str, category: str, action: str, details: str) -> AuditLog:
    entry = AuditLog(
        time=now_stamp(),
        user=user_name,
        category=category,
        action=action,
        details=details,
    )
    db.add(entry)
    return entry


def push_notification(
    db: Session,
    category: str,
    title: str,
    message: str,
    action_label: str = "Open",
    action_type: str = "tab",
    action_target: str = "dashboard",
) -> Notification:
    notif = Notification(
        id=f"N-{int(datetime.now().timestamp() * 1000)}",
        category=category,
        title=title,
        message=message,
        time_label="Just now",
        read=False,
        action_label=action_label,
        action_type=action_type,
        action_target=action_target,
    )
    db.add(notif)
    return notif
