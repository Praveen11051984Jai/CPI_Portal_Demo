from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.audit import log_audit, push_notification
from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import Employee, LeaveRequest, OnboardingItem, User
from app.schemas import (
    EmployeeCreate,
    EmployeeOut,
    LeaveDecision,
    LeaveRequestCreate,
    LeaveRequestOut,
    OnboardingItemOut,
)

router = APIRouter(prefix="/api/hr", tags=["hr"])


@router.get("/employees", response_model=List[EmployeeOut])
def list_employees(
    dept: Optional[str] = None,
    search: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Employee)
    if dept and dept != "all":
        query = query.filter(Employee.dept == dept)
    emps = query.order_by(Employee.id).all()
    if search:
        q = search.strip().lower()
        emps = [
            e
            for e in emps
            if q in e.name.lower() or q in e.role.lower() or q in e.dept.lower()
        ]
    return emps


@router.post("/employees", response_model=EmployeeOut)
def create_employee(
    payload: EmployeeCreate,
    current_user: User = Depends(require_roles(["HR"])),
    db: Session = Depends(get_db),
):
    count = db.query(Employee).count() + 1
    emp_id = f"EMP-{count:02d}"
    while db.query(Employee).filter(Employee.id == emp_id).first():
        count += 1
        emp_id = f"EMP-{count:02d}"

    emp = Employee(
        id=emp_id,
        name=payload.name.strip(),
        role=payload.role.strip(),
        dept=payload.dept,
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        join_date=datetime.now().strftime("%Y-%m-%d"),
        base_salary_php=payload.base_salary_php,
        comm_php=0.0,
        deductions_php=3500.0,
        status="Active",
        attendance="Present",
        check_in="09:00 AM",
        payroll_status="Pending",
    )
    db.add(emp)
    log_audit(
        db,
        current_user.name,
        "HR",
        "Employee Added",
        f"Onboarded {emp.name} ({emp.dept})",
    )
    db.commit()
    db.refresh(emp)
    return emp


@router.post("/employees/{emp_id}/cycle-attendance", response_model=EmployeeOut)
def cycle_attendance(
    emp_id: str,
    current_user: User = Depends(require_roles(["HR"])),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    order = ["Present", "Remote", "On Leave"]
    idx = order.index(emp.attendance) if emp.attendance in order else 0
    emp.attendance = order[(idx + 1) % len(order)]
    emp.status = "On Leave" if emp.attendance == "On Leave" else "Active"
    emp.check_in = "—" if emp.attendance == "On Leave" else "08:55 AM"

    log_audit(
        db,
        current_user.name,
        "HR",
        "Attendance Updated",
        f"{emp.name} marked as {emp.attendance}",
    )
    db.commit()
    db.refresh(emp)
    return emp


@router.get("/leaves", response_model=List[LeaveRequestOut])
def list_leaves(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(LeaveRequest).order_by(LeaveRequest.created_at.desc()).all()


@router.post("/leaves", response_model=LeaveRequestOut)
def apply_leave(
    payload: LeaveRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == payload.emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    count = db.query(LeaveRequest).count() + 1
    leave_id = f"LV-2026-{count:02d}"
    while db.query(LeaveRequest).filter(LeaveRequest.id == leave_id).first():
        count += 1
        leave_id = f"LV-2026-{count:02d}"

    lv = LeaveRequest(
        id=leave_id,
        emp_id=emp.id,
        emp_name=emp.name,
        type=payload.type,
        dates=payload.dates.strip(),
        days=payload.days,
        reason=payload.reason.strip(),
        status="Pending",
    )
    db.add(lv)
    push_notification(
        db,
        category="HR",
        title=f"New Leave Request: {emp.name}",
        message=f"{payload.type} leave ({payload.dates}) submitted.",
        action_label="Review Leave",
        action_type="hr",
        action_target="attendance",
    )
    log_audit(db, current_user.name, "HR", "Leave Applied", f"{emp.name} applied for leave")
    db.commit()
    db.refresh(lv)
    return lv


@router.post("/leaves/{leave_id}/decide", response_model=LeaveRequestOut)
def decide_leave(
    leave_id: str,
    payload: LeaveDecision,
    current_user: User = Depends(require_roles(["HR", "Approver"])),
    db: Session = Depends(get_db),
):
    if payload.decision not in ("Approved", "Rejected"):
        raise HTTPException(status_code=400, detail="Decision must be Approved or Rejected")

    lv = db.query(LeaveRequest).filter(LeaveRequest.id == leave_id).first()
    if not lv:
        raise HTTPException(status_code=404, detail="Leave request not found")

    lv.status = payload.decision
    lv.decided_by = current_user.name
    if payload.decision == "Approved":
        emp = db.query(Employee).filter(Employee.id == lv.emp_id).first()
        if emp:
            emp.status = "On Leave"
            emp.attendance = "On Leave"
            emp.check_in = "—"

    push_notification(
        db,
        category="HR",
        title=f"Leave {payload.decision}: {lv.emp_name}",
        message=f"{lv.type} leave ({lv.dates}) has been {payload.decision.lower()}.",
        action_label="View HR",
        action_type="hr",
        action_target="attendance",
    )
    log_audit(
        db,
        current_user.name,
        "HR",
        f"Leave {payload.decision}",
        f"{payload.decision} {lv.type} leave for {lv.emp_name}",
    )
    db.commit()
    db.refresh(lv)
    return lv


@router.post("/payroll/run")
def run_payroll_all(
    current_user: User = Depends(require_roles(["HR", "Finance"])),
    db: Session = Depends(get_db),
):
    emps = db.query(Employee).all()
    for emp in emps:
        emp.payroll_status = "Paid"
    push_notification(
        db,
        category="HR",
        title="December 2026 Payroll Completed",
        message=f"Disbursed payroll for {len(emps)} employees.",
        action_label="View Payroll",
        action_type="hr",
        action_target="payroll",
    )
    log_audit(
        db,
        current_user.name,
        "HR",
        "Payroll Disbursed",
        "Marked all December 2026 employee payslips as Paid",
    )
    db.commit()
    return {"updated": len(emps), "status": "Paid"}


@router.get("/onboarding", response_model=List[OnboardingItemOut])
def list_onboarding(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(OnboardingItem).order_by(OnboardingItem.sort_order, OnboardingItem.id).all()


@router.patch("/onboarding/{item_id}/toggle", response_model=OnboardingItemOut)
def toggle_onboarding_item(
    item_id: int,
    current_user: User = Depends(require_roles(["HR"])),
    db: Session = Depends(get_db),
):
    item = db.query(OnboardingItem).filter(OnboardingItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Onboarding item not found")
    item.done = not item.done
    log_audit(
        db,
        current_user.name,
        "HR",
        "Onboarding Updated",
        f"Marked '{item.title}' as {'done' if item.done else 'pending'}",
    )
    db.commit()
    db.refresh(item)
    return item
