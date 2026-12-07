import io
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.auth import get_password_hash, require_roles
from app.database import get_db
from app.models import AuditLog, NcfRate, SystemSettings, User
from app.schemas import (
    AuditLogOut,
    NcfRateCreate,
    NcfRateOut,
    SettingsOut,
    SettingsUpdate,
    UserCreate,
    UserOut,
    UserUpdate,
)
from retention_cli import run_retention_policy

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/users", response_model=List[UserOut])
def list_users(
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.id).all()


@router.post("/users", response_model=UserOut)
def create_user(
    payload: UserCreate,
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    uname = payload.username.strip().lower()
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=400, detail="Username already exists")

    parts = [p[0] for p in payload.name.split() if p]
    initials = "".join(parts[:3]).upper() or uname[:2].upper()
    user = User(
        name=payload.name.strip(),
        username=uname,
        email=payload.email,
        initials=initials,
        hashed_password=get_password_hash(payload.password),
        role=payload.role,
        approver=payload.approver,
        active=True,
    )
    db.add(user)
    log_audit(db, current_user.name, "Admin", "User Created", f"Created user {uname} ({payload.role})")
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.role is not None:
        user.role = payload.role
    if payload.approver is not None:
        user.approver = payload.approver
    if payload.active is not None:
        user.active = payload.active

    log_audit(
        db,
        current_user.name,
        "Admin",
        "User Updated",
        f"Updated {user.username}: active={user.active}, role={user.role}, approver={user.approver}",
    )
    db.commit()
    db.refresh(user)
    return user


@router.get("/settings", response_model=SettingsOut)
def get_settings_record(
    current_user: User = Depends(require_roles(["Super User / Admin", "Finance", "Approver", "Booking Team", "HR"])),
    db: Session = Depends(get_db),
):
    settings = db.query(SystemSettings).first()
    if not settings:
        settings = SystemSettings(id=1)
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


@router.put("/settings", response_model=SettingsOut)
def update_settings_record(
    payload: SettingsUpdate,
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    settings = db.query(SystemSettings).first()
    if not settings:
        settings = SystemSettings(id=1)
        db.add(settings)

    for key, val in payload.model_dump(exclude_unset=True).items():
        setattr(settings, key, val)

    log_audit(
        db,
        current_user.name,
        "Settings",
        "ROE & Defaults Updated",
        f"Live ROE set to ₱{settings.roe} / USD; Comm Cruise={settings.comm_cruise}%",
    )
    db.commit()
    db.refresh(settings)
    return settings


@router.get("/ncf", response_model=List[NcfRateOut])
def list_ncf(
    current_user: User = Depends(require_roles(["Super User / Admin", "Finance", "Booking Team", "Approver"])),
    db: Session = Depends(get_db),
):
    return db.query(NcfRate).order_by(NcfRate.voyage).all()


@router.post("/ncf", response_model=NcfRateOut)
def upsert_ncf(
    payload: NcfRateCreate,
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    voyage = payload.voyage.strip().upper()
    rate = db.query(NcfRate).filter(NcfRate.voyage == voyage).first()
    if rate:
        rate.ncf_usd = payload.ncf_usd
    else:
        rate = NcfRate(voyage=voyage, ncf_usd=payload.ncf_usd)
        db.add(rate)

    log_audit(db, current_user.name, "Admin", "NCF Updated", f"{voyage} set to ${payload.ncf_usd:,.2f}")
    db.commit()
    db.refresh(rate)
    return rate


@router.get("/ncf/template")
def download_ncf_template():
    wb = Workbook()
    ws = wb.active
    ws.title = "NCF Rates"
    ws.append(["Voyage", "NCF_USD"])
    ws.append(["U740A", 406.00])
    ws.append(["Y722", 203.00])
    ws.append(["E627", 245.00])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=CPI_NCF_Template.xlsx"},
    )


@router.post("/ncf/upload")
async def upload_ncf_excel(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    content = await file.read()
    try:
        wb = load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid Excel file: {exc}")

    updated = 0
    for idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
        if not row or len(row) < 2:
            continue
        voyage_raw, ncf_raw = row[0], row[1]
        if idx == 1 and str(voyage_raw).strip().lower() in ("voyage", "voyage code"):
            continue
        if not voyage_raw or ncf_raw is None:
            continue
        try:
            ncf_val = float(ncf_raw)
        except (TypeError, ValueError):
            continue
        voyage = str(voyage_raw).strip().upper()
        rate = db.query(NcfRate).filter(NcfRate.voyage == voyage).first()
        if rate:
            rate.ncf_usd = ncf_val
        else:
            db.add(NcfRate(voyage=voyage, ncf_usd=ncf_val))
        updated += 1

    log_audit(
        db,
        current_user.name,
        "Admin",
        "NCF Excel Uploaded",
        f"Imported/updated {updated} voyage NCF rates from {file.filename}",
    )
    db.commit()
    return {"updated": updated, "filename": file.filename}


@router.post("/retention/run")
def trigger_retention_check(
    current_user: User = Depends(require_roles(["Super User / Admin"])),
    db: Session = Depends(get_db),
):
    summary = run_retention_policy(db, actor=current_user.name)
    return summary


@router.get("/logs", response_model=List[AuditLogOut])
def list_audit_logs(
    search: Optional[str] = None,
    current_user: User = Depends(require_roles(["Super User / Admin", "Approver", "Finance", "HR"])),
    db: Session = Depends(get_db),
):
    logs = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(250).all()
    if search:
        q = search.strip().lower()
        logs = [
            l
            for l in logs
            if q in l.user.lower()
            or q in l.category.lower()
            or q in l.action.lower()
            or q in l.details.lower()
        ]
    return logs
