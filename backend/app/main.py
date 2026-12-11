from contextlib import asynccontextmanager
import sys
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import get_current_user, is_agent_user
from app.config import get_settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import Booking, Employee, Lead, PaymentSheet, User
from app.routers import admin, auth, bookings, dashboard, employee_hub, hr, leads, notifications, payments, voyages
from app.storage import read_stored_file

settings = get_settings()

settings.upload_path.mkdir(parents=True, exist_ok=True)


def ensure_db_initialized_and_seeded() -> None:
    """Create tables if missing and seed demo data automatically when database is empty."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        has_users = db.query(User.id).first() is not None
    finally:
        db.close()

    if not has_users:
        runtime_str = str(settings.runtime_dir)
        if runtime_str not in sys.path:
            sys.path.insert(0, runtime_str)
        from seed import seed

        seed()
    else:
        runtime_str = str(settings.runtime_dir)
        if runtime_str not in sys.path:
            sys.path.insert(0, runtime_str)
        from seed import ensure_demo_users

        ensure_demo_users()

    db_hub = SessionLocal()
    try:
        employee_hub.ensure_employee_hub_seeded(db_hub)
    finally:
        db_hub.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_db_initialized_and_seeded()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="3.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

_cors_origins = settings.cors_origins_list
_allow_all_cors = "*" in _cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[] if _allow_all_cors else _cors_origins,
    allow_origin_regex=".*" if _allow_all_cors else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(settings.upload_path)), name="uploads")

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(bookings.router)
app.include_router(payments.router)
app.include_router(leads.router)
app.include_router(hr.router)
app.include_router(employee_hub.router)
app.include_router(admin.router)
app.include_router(notifications.router)
app.include_router(voyages.router)


@app.get("/health", tags=["health"])
def health_probe(db: Session = Depends(get_db)):
    """Health probe endpoint for Azure Container Apps & desktop launcher."""
    db.execute(text("SELECT 1"))
    return {"status": "healthy", "service": "cpi-portal-api", "version": "3.0.0"}


@app.get("/api/files/{file_path:path}", tags=["files"])
def serve_protected_file(
    file_path: str,
    current_user: User = Depends(get_current_user),
):
    """Serve PDFs and payment proofs from private Azure Blob Storage or local /uploads."""
    if current_user.role == "Finance" and file_path.startswith("confirmations/"):
        raise HTTPException(status_code=403, detail="Finance cannot access passenger confirmation PDFs")
    data, content_type = read_stored_file(file_path)
    return Response(content=data, media_type=content_type)


@app.get("/api/search", tags=["search"])
def global_search(
    q: str = Query("", min_length=1),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    term = q.strip().lower()
    agent_only = is_agent_user(current_user)

    sheets_q = db.query(PaymentSheet)
    bookings_q = db.query(Booking)
    leads_q = db.query(Lead)
    if agent_only:
        sheets_q = sheets_q.filter(
            (PaymentSheet.owner_agent == current_user.username)
            | (PaymentSheet.created_by_user_id == current_user.id)
        )
        bookings_q = bookings_q.filter(
            (Booking.owner_agent == current_user.username)
            | (Booking.created_by_user_id == current_user.id)
        )
        leads_q = leads_q.filter(
            (Lead.owner_agent == current_user.username)
            | (Lead.created_by_user_id == current_user.id)
        )

    sheets = [
        {"id": s.id, "name": s.name, "voyage": s.voyage, "balance": s.balance}
        for s in sheets_q.all()
        if term in s.name.lower() or term in s.voyage.lower()
    ]
    bookings_res = [
        {"code": b.code, "passengers": b.passengers}
        for b in bookings_q.all()
        if term in b.code.lower() or term in b.passengers.lower()
    ][:5]
    leads_res = [
        {"id": l.id, "name": l.name, "stage": l.stage}
        for l in leads_q.all()
        if term in l.name.lower() or term in l.voyage.lower()
    ][:5]
    employees_res = [
        {"id": e.id, "name": e.name, "dept": e.dept}
        for e in db.query(Employee).all()
        if term in e.name.lower() or term in e.dept.lower()
    ][:5]
    return {
        "sheets": sheets,
        "bookings": bookings_res,
        "leads": leads_res,
        "employees": employees_res,
    }


# Serve bundled React SPA when static_frontend/ exists (desktop exe / single-container mode)
_static_dir = settings.static_frontend_dir
if _static_dir.is_dir():
    _assets_dir = _static_dir / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "uploads/", "health", "docs", "redoc", "openapi.json")):
            raise HTTPException(status_code=404, detail="Not Found")
        if full_path:
            target = (_static_dir / full_path).resolve()
            if str(target).startswith(str(_static_dir.resolve())) and target.is_file():
                return FileResponse(target)
        return FileResponse(_static_dir / "index.html")
