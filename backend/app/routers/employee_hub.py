import calendar
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.audit import log_audit, now_stamp, push_notification
from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import AttendanceLog, Employee, HrPolicyMemo, LeaveRequest, Payslip, User
from app.pdf_generator import generate_payslip_pdf
from app.schemas import (
    AttendanceActionPayload,
    AttendanceLogOut,
    EmployeeOut,
    HrPolicyMemoOut,
    LeaveDecision,
    LeaveHubSubmit,
    LeaveRequestOut,
    PayslipGeneratePayload,
    PayslipOut,
)
from app.storage import save_uploaded_file

router = APIRouter(prefix="/api/employee-hub", tags=["employee-hub"])

MONTH_NAMES = [
    "",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
]


def _is_hr_or_admin(user: User) -> bool:
    return bool(user.approver or user.role in ("Super User / Admin", "Admin", "HR", "Approver"))


def _compute_ph_semi_monthly_payslip(emp: Employee, year: int, month_num: int, cutoff_number: int) -> dict:
    """Calculate realistic Philippines semi-monthly (15-day cutoff) payroll breakdown."""
    semi_basic = round(float(emp.base_salary_php or 42000.0) / 2.0, 2)
    ot_allow = round(float(emp.comm_php or 0.0) * 0.15 if cutoff_number == 2 else 1200.0, 2)
    if emp.dept in ("Executive", "HR & Admin") and cutoff_number == 1:
        ot_allow = 1500.0
    gross = semi_basic + ot_allow

    # Realistic PH semi-monthly statutory split (SSS, PhilHealth, Pag-IBIG, BIR Withholding Tax)
    sss = round(min(1350.0, max(450.0, semi_basic * 0.036)), 2) if cutoff_number == 1 else 0.0
    philhealth = round(min(1250.0, max(350.0, semi_basic * 0.025)), 2) if cutoff_number == 2 else 0.0
    pagibig = 100.0 if cutoff_number == 1 else 100.0
    taxable = max(0.0, gross - (sss + philhealth + pagibig) - 10417.0)
    wtax = round(taxable * 0.15, 2)
    net_pay = round(gross - (sss + philhealth + pagibig + wtax), 2)

    last_day = calendar.monthrange(year, month_num)[1]
    mon = MONTH_NAMES[month_num]
    if cutoff_number == 1:
        cutoff_label = f"1st Cutoff (1st – 15th {mon})"
        pay_date = f"15 {mon[:3]} {year}"
    else:
        cutoff_label = f"2nd Cutoff (16th – {last_day}th {mon})"
        pay_date = f"{last_day} {mon[:3]} {year}"

    return {
        "cutoff_label": cutoff_label,
        "pay_date": pay_date,
        "basic_salary_php": semi_basic,
        "overtime_allowances_php": ot_allow,
        "sss_php": sss,
        "philhealth_php": philhealth,
        "pagibig_php": pagibig,
        "withholding_tax_php": wtax,
        "net_pay_php": net_pay,
    }


def _recompute_emp_leave_used(db: Session, emp: Employee) -> float:
    approved = (
        db.query(LeaveRequest)
        .filter(LeaveRequest.emp_id == emp.id, LeaveRequest.status == "Approved")
        .all()
    )
    used = round(sum(float(lv.days_requested or lv.days or 0.0) for lv in approved), 2)
    emp.leave_used_days = used
    return used


def _resolve_employee_for_user(db: Session, current_user: User) -> Employee:
    emp = db.query(Employee).filter(Employee.username == current_user.username).first()
    if not emp:
        emp = db.query(Employee).filter(Employee.email == current_user.email).first()
        if emp:
            emp.username = current_user.username
            db.flush()
    if not emp:
        # Match seeded executive names or create a clean linked profile
        name_low = (current_user.name or "").lower()
        for cand in db.query(Employee).all():
            if cand.username is None and (
                cand.email.lower() == (current_user.email or "").lower()
                or cand.name.lower().split("(")[0].strip() in name_low
            ):
                cand.username = current_user.username
                emp = cand
                db.flush()
                break
    if not emp:
        cnt = db.query(Employee).count() + 1
        emp_id = f"EMP-{cnt:02d}"
        while db.query(Employee).filter(Employee.id == emp_id).first():
            cnt += 1
            emp_id = f"EMP-{cnt:02d}"
        emp = Employee(
            id=emp_id,
            username=current_user.username,
            name=current_user.name,
            role=current_user.role,
            dept="Reservations" if "reservation" in current_user.role.lower() else "Booking & Sales",
            email=current_user.email,
            phone="+63 917 555 0100",
            join_date="2024-01-15",
            base_salary_php=46000.0,
            comm_php=12000.0,
            deductions_php=3800.0,
            leave_total_credits=10.0,
            leave_used_days=0.0,
            status="Active",
            attendance="Present",
            check_in="08:55 AM",
            payroll_status="Paid",
        )
        db.add(emp)
        db.flush()
    return emp


def ensure_employee_hub_seeded(db: Session) -> None:
    """Safely link demo users to Employee rows and seed Employee Hub sample data without wiping existing DB records."""
    username_to_emp = {
        "kzt": ("EMP-01", "Krizzia Zaldivar Tripathi (KZT)", "Super User / Admin", "Executive", "kzt@cruisepro.ph", 145000.0, 28500.0),
        "nancy": ("EMP-02", "Nancy (VP)", "VP Operations & Approver", "Executive", "nancy@cruisepro.ph", 130000.0, 19000.0),
        "teesh": ("EMP-03", "Teesh (Finance)", "Finance & Settlement Lead", "Finance", "teesh@cruisepro.ph", 78000.0, 5000.0),
        "agent1": ("EMP-04", "Agent 1 (Reservation)", "Senior Cruise Specialist", "Reservations", "agent1@cruisepro.ph", 48000.0, 22000.0),
        "agent2": ("EMP-05", "Agent 2 (Booking)", "Cruise Sales Consultant", "Booking & Sales", "agent2@cruisepro.ph", 44000.0, 18600.0),
    }

    linked_emps: List[Employee] = []
    for uname, (eid, ename, erole, edept, eemail, sal, comm) in username_to_emp.items():
        emp = db.query(Employee).filter(Employee.username == uname).first()
        if not emp:
            emp = db.query(Employee).filter(Employee.id == eid).first()
        if emp:
            if not emp.username:
                emp.username = uname
            if uname in ("agent1", "agent2"):
                emp.name = ename
                emp.email = eemail
            if not emp.leave_total_credits:
                emp.leave_total_credits = 10.0
        else:
            emp = Employee(
                id=eid,
                username=uname,
                name=ename,
                role=erole,
                dept=edept,
                email=eemail,
                phone="+63 917 100 0099",
                join_date="2022-03-01",
                base_salary_php=sal,
                comm_php=comm,
                deductions_php=round(sal * 0.08, 2),
                leave_total_credits=10.0,
                leave_used_days=0.0,
                status="Active",
                attendance="Present",
                check_in="08:50 AM",
                payroll_status="Paid",
            )
            db.add(emp)
        db.flush()
        linked_emps.append(emp)

    # Seed realistic leave history for agent1 (3 days approved -> 7 days remaining) & agent2 (2 days approved) if missing
    if not db.query(LeaveRequest).filter(LeaveRequest.id == "LV-2026-A1").first():
        a1 = db.query(Employee).filter(Employee.username == "agent1").first()
        if a1:
            db.add(
                LeaveRequest(
                    id="LV-2026-A1",
                    emp_id=a1.id,
                    emp_name=a1.name,
                    type="Vacation",
                    dates="2026-02-18 to 2026-02-20",
                    start_date="2026-02-18",
                    end_date="2026-02-20",
                    days=3,
                    days_requested=3.0,
                    submitted_on="2026-02-10",
                    reason="Family vacation in Palawan",
                    status="Approved",
                    decided_by="Nancy (VP)",
                )
            )
    if not db.query(LeaveRequest).filter(LeaveRequest.id == "LV-2026-A2").first():
        a1 = db.query(Employee).filter(Employee.username == "agent1").first()
        if a1:
            db.add(
                LeaveRequest(
                    id="LV-2026-A2",
                    emp_id=a1.id,
                    emp_name=a1.name,
                    type="Sick",
                    dates="2026-04-14 to 2026-04-14",
                    start_date="2026-04-14",
                    end_date="2026-04-14",
                    days=1,
                    days_requested=1.0,
                    submitted_on="2026-04-13",
                    reason="Dental appointment",
                    status="Pending",
                )
            )
    if not db.query(LeaveRequest).filter(LeaveRequest.id == "LV-2026-B1").first():
        a2 = db.query(Employee).filter(Employee.username == "agent2").first()
        if a2:
            db.add(
                LeaveRequest(
                    id="LV-2026-B1",
                    emp_id=a2.id,
                    emp_name=a2.name,
                    type="Vacation",
                    dates="2026-03-11 to 2026-03-12",
                    start_date="2026-03-11",
                    end_date="2026-03-12",
                    days=2,
                    days_requested=2.0,
                    submitted_on="2026-03-01",
                    reason="Out-of-town personal break",
                    status="Approved",
                    decided_by="Krizzia Zaldivar Tripathi (KZT)",
                )
            )
    db.flush()

    for emp in linked_emps:
        _recompute_emp_leave_used(db, emp)

    # Seed sample attendance logs if none exist for linked users
    for emp in linked_emps:
        if db.query(AttendanceLog).filter(AttendanceLog.emp_id == emp.id).count() == 0:
            db.add_all([
                AttendanceLog(emp_id=emp.id, work_date="2026-04-08", time_in="08:52 AM", time_out="06:04 PM", status="Present", notes="Makati Office"),
                AttendanceLog(emp_id=emp.id, work_date="2026-04-09", time_in="08:47 AM", time_out="06:01 PM", status="Present", notes="Makati Office"),
                AttendanceLog(emp_id=emp.id, work_date="2026-04-10", time_in="08:55 AM", time_out="06:05 PM", status="Remote", notes="WFH Shift"),
            ])

    # Seed semi-monthly payslips for January, February, March, and April 2026 (2 cutoffs per month)
    if db.query(Payslip).count() == 0:
        for emp in linked_emps:
            for m in (1, 2, 3, 4):
                for cutoff in (1, 2):
                    ps_id = f"PS-2026-{m:02d}-C{cutoff}-{emp.id}"
                    calc = _compute_ph_semi_monthly_payslip(emp, 2026, m, cutoff)
                    db.add(
                        Payslip(
                            id=ps_id,
                            emp_id=emp.id,
                            emp_name=emp.name,
                            position=emp.role,
                            dept=emp.dept,
                            year=2026,
                            month_num=m,
                            month_name=MONTH_NAMES[m],
                            cutoff_number=cutoff,
                            cutoff_label=calc["cutoff_label"],
                            pay_date=calc["pay_date"],
                            basic_salary_php=calc["basic_salary_php"],
                            overtime_allowances_php=calc["overtime_allowances_php"],
                            sss_php=calc["sss_php"],
                            philhealth_php=calc["philhealth_php"],
                            pagibig_php=calc["pagibig_php"],
                            withholding_tax_php=calc["withholding_tax_php"],
                            net_pay_php=calc["net_pay_php"],
                            status="Paid",
                        )
                    )

    # Seed CPI Makati Company Policies & Memos
    if db.query(HrPolicyMemo).count() == 0:
        db.add_all([
            HrPolicyMemo(
                id="POL-2026-01",
                title="Semi-Monthly Payroll Cutoff & Timekeeping Guidelines",
                category="Company Policy",
                summary="Philippines semi-monthly 15-day payroll cutoffs (1st–15th and 16th–End of Month) and daily attendance logging rules.",
                content=(
                    "Cruise Professionals, Inc. (Makati City) processes employee compensation on a Philippines semi-monthly schedule:\n\n"
                    "• 1st Cutoff: 1st to 15th of the month — Pay Date on the 15th (includes SSS & Pag-IBIG statutory deductions).\n"
                    "• 2nd Cutoff: 16th to End of Month — Pay Date on the 30th/31st (includes PhilHealth, Pag-IBIG & BIR Withholding Tax).\n\n"
                    "All employees must record Time In and Time Out daily via Employee Hub -> Attendance & Leave prior to cutoff closing."
                ),
                published_by="Krizzia Zaldivar Tripathi (KZT)",
                published_date="2026-01-05",
            ),
            HrPolicyMemo(
                id="POL-2026-02",
                title="Annual Leave, Sick & Undertime Filing Policy",
                category="Company Policy",
                summary="10-day annual leave credit allocation, advance notice timelines, and 0.5-day Undertime rules.",
                content=(
                    "Each regular CPI employee receives 10 days of annual leave credits per calendar year covering Vacation, Sick, Emergency, and Undertime filings.\n\n"
                    "• Vacation Leave: File at least 5 working days prior via Employee Hub.\n"
                    "• Sick / Emergency Leave: Notify your Team Lead and file on the same business day.\n"
                    "• Undertime: File using decimal days (e.g., 0.5 days for half-day absence).\n\n"
                    "Approved leaves automatically deduct from your Available Leave Balance."
                ),
                published_by="Nancy (VP)",
                published_date="2026-01-10",
            ),
            HrPolicyMemo(
                id="MEM-2026-03",
                title="2026 Philippine Holiday & Makati Office Schedule",
                category="Announcement",
                summary="Official DOLE regular/special non-working holidays and Makati office hours (9:00 AM – 6:00 PM PHT).",
                content=(
                    "Standard CPI Makati City office hours are Monday to Friday, 9:00 AM to 6:00 PM PHT.\n\n"
                    "All Philippine Regular Holidays (Araw ng Kagitingan, Labor Day, Independence Day, Bonifacio Day, Christmas Day, Rizal Day) are observed. "
                    "Operations staff covering Princess Cruises sailing emergencies on holidays receive corresponding holiday premium pay reflected in the next 15-day cutoff payslip."
                ),
                published_by="Elena Mendoza (HR & Admin)",
                published_date="2026-02-01",
            ),
            HrPolicyMemo(
                id="MEM-2026-04",
                title="Data Privacy Act & 90-Day Passenger PII Retention Reminder",
                category="Internal Memo",
                summary="Strict compliance reminder for handling guest passport, DOB, and contact details after sailing.",
                content=(
                    "In compliance with the Philippine Data Privacy Act (RA 10173) and Princess Cruises GSA standards, passenger personal details (DOB, address, email, phone) "
                    "are automatically purged 90 days after disembarkation. Never export passenger PII to personal devices."
                ),
                published_by="Krizzia Zaldivar Tripathi (KZT)",
                published_date="2026-03-15",
            ),
        ])
    db.commit()


@router.get("/overview")
def get_employee_hub_overview(
    year: int = 2026,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return ONLY the current user's personal Employee Hub workspace (+ HR Management queue for Admin/HR)."""
    ensure_employee_hub_seeded(db)
    emp = _resolve_employee_for_user(db, current_user)
    used_days = _recompute_emp_leave_used(db, emp)
    db.commit()

    total_credits = round(float(emp.leave_total_credits or 10.0), 2)
    available_balance = max(0.0, round(total_credits - used_days, 2))
    fmt_num = lambda x: int(x) if float(x).is_integer() else round(x, 2)
    summary_text = (
        f"{fmt_num(total_credits)} days total | "
        f"{fmt_num(used_days)} days used | "
        f"{fmt_num(available_balance)} days remaining"
    )

    my_leaves = (
        db.query(LeaveRequest)
        .filter(LeaveRequest.emp_id == emp.id)
        .order_by(LeaveRequest.created_at.desc())
        .all()
    )
    my_attendance = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.emp_id == emp.id)
        .order_by(AttendanceLog.work_date.desc(), AttendanceLog.id.desc())
        .limit(30)
        .all()
    )
    my_payslips = (
        db.query(Payslip)
        .filter(Payslip.emp_id == emp.id, Payslip.year == year)
        .order_by(Payslip.month_num, Payslip.cutoff_number)
        .all()
    )
    policies = db.query(HrPolicyMemo).order_by(HrPolicyMemo.published_date.desc(), HrPolicyMemo.id.desc()).all()

    today_str = datetime.now().strftime("%Y-%m-%d")
    today_log = next((a for a in my_attendance if a.work_date == today_str), None)

    hr_management = None
    if _is_hr_or_admin(current_user):
        all_leaves = db.query(LeaveRequest).order_by(LeaveRequest.created_at.desc()).all()
        all_emps = db.query(Employee).order_by(Employee.id).all()
        hr_management = {
            "pending_leaves": [LeaveRequestOut.model_validate(lv) for lv in all_leaves if lv.status == "Pending"],
            "all_leaves": [LeaveRequestOut.model_validate(lv) for lv in all_leaves],
            "employees": [EmployeeOut.model_validate(e) for e in all_emps],
        }

    return {
        "employee": EmployeeOut.model_validate(emp),
        "is_hr_admin": _is_hr_or_admin(current_user),
        "leave_summary": {
            "total_credits": total_credits,
            "used_days": used_days,
            "available_balance": available_balance,
            "summary_text": summary_text,
        },
        "today_attendance": AttendanceLogOut.model_validate(today_log) if today_log else None,
        "attendance_logs": [AttendanceLogOut.model_validate(a) for a in my_attendance],
        "leave_requests": [LeaveRequestOut.model_validate(lv) for lv in my_leaves],
        "payslips": [PayslipOut.model_validate(ps) for ps in my_payslips],
        "policies": [HrPolicyMemoOut.model_validate(p) for p in policies],
        "hr_management": hr_management,
    }


@router.post("/attendance/time-in", response_model=AttendanceLogOut)
def record_time_in(
    payload: Optional[AttendanceActionPayload] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    emp = _resolve_employee_for_user(db, current_user)
    today_str = datetime.now().strftime("%Y-%m-%d")
    now_t = datetime.now().strftime("%I:%M %p")
    log = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.emp_id == emp.id, AttendanceLog.work_date == today_str)
        .first()
    )
    if log and log.time_in:
        return log
    if not log:
        log = AttendanceLog(
            emp_id=emp.id,
            work_date=today_str,
            time_in=now_t,
            time_out="",
            status="Present",
            notes=(payload.notes.strip() if payload and payload.notes else "Makati Office"),
        )
        db.add(log)
    else:
        log.time_in = now_t
    emp.attendance = "Present"
    emp.check_in = now_t
    log_audit(db, current_user.name, "Employee Hub", "Time In", f"{emp.name} timed in at {now_t}")
    db.commit()
    db.refresh(log)
    return log


@router.post("/attendance/time-out", response_model=AttendanceLogOut)
def record_time_out(
    payload: Optional[AttendanceActionPayload] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    emp = _resolve_employee_for_user(db, current_user)
    today_str = datetime.now().strftime("%Y-%m-%d")
    now_t = datetime.now().strftime("%I:%M %p")
    log = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.emp_id == emp.id, AttendanceLog.work_date == today_str)
        .first()
    )
    if not log:
        log = AttendanceLog(
            emp_id=emp.id,
            work_date=today_str,
            time_in=emp.check_in or "09:00 AM",
            time_out=now_t,
            status="Present",
            notes=(payload.notes.strip() if payload and payload.notes else "Makati Office"),
        )
        db.add(log)
    else:
        log.time_out = now_t
        if payload and payload.notes:
            log.notes = payload.notes.strip()
    log_audit(db, current_user.name, "Employee Hub", "Time Out", f"{emp.name} timed out at {now_t}")
    db.commit()
    db.refresh(log)
    return log


@router.post("/leaves", response_model=LeaveRequestOut)
def submit_personal_leave(
    payload: LeaveHubSubmit,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    emp = _resolve_employee_for_user(db, current_user)
    used_days = _recompute_emp_leave_used(db, emp)
    available = max(0.0, round(float(emp.leave_total_credits or 10.0) - used_days, 2))
    req_days = round(float(payload.days_requested or 0.0), 2)
    if req_days <= 0:
        raise HTTPException(status_code=400, detail="Number of days requested must be greater than 0.")
    if req_days > available + 1e-6:
        raise HTTPException(
            status_code=400,
            detail=f"Requested {req_days} day(s) exceeds your Available Leave Balance ({available} days).",
        )

    count = db.query(LeaveRequest).count() + 1
    leave_id = f"LV-2026-{count:02d}"
    while db.query(LeaveRequest).filter(LeaveRequest.id == leave_id).first():
        count += 1
        leave_id = f"LV-2026-{count:02d}"

    dates_lbl = (
        payload.start_date
        if payload.start_date == payload.end_date
        else f"{payload.start_date} to {payload.end_date}"
    )
    lv = LeaveRequest(
        id=leave_id,
        emp_id=emp.id,
        emp_name=emp.name,
        type=payload.leave_type.strip(),
        dates=dates_lbl,
        start_date=payload.start_date.strip(),
        end_date=payload.end_date.strip(),
        days=max(1, int(round(req_days))),
        days_requested=req_days,
        submitted_on=datetime.now().strftime("%Y-%m-%d"),
        reason=(payload.reason or "").strip() or "Personal leave request",
        status="Pending",
    )
    db.add(lv)
    push_notification(
        db,
        category="HR",
        title=f"Leave Request: {emp.name}",
        message=f"{lv.type} ({req_days}d · {dates_lbl}) awaiting HR approval.",
        action_label="Review Leave",
        action_type="tab",
        action_target="employee-hub",
    )
    log_audit(db, current_user.name, "Employee Hub", "Leave Submitted", f"{emp.name}: {lv.type} ({req_days}d)")
    db.commit()
    db.refresh(lv)
    return lv


@router.post("/leaves/{leave_id}/decide", response_model=LeaveRequestOut)
def decide_employee_leave(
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
    emp = db.query(Employee).filter(Employee.id == lv.emp_id).first()
    if emp:
        db.flush()
        _recompute_emp_leave_used(db, emp)
        if payload.decision == "Approved":
            emp.status = "On Leave"
            emp.attendance = "On Leave"

    push_notification(
        db,
        category="HR",
        title=f"Leave {payload.decision}: {lv.emp_name}",
        message=f"{lv.type} ({lv.days_requested}d) was {payload.decision.lower()} by {current_user.name}.",
        action_label="Open Employee Hub",
        action_type="tab",
        action_target="employee-hub",
    )
    log_audit(db, current_user.name, "HR", f"Leave {payload.decision}", f"{lv.id} ({lv.emp_name}) -> {payload.decision}")
    db.commit()
    db.refresh(lv)
    return lv


@router.get("/payslips/{payslip_id}/pdf")
def download_payslip_pdf(
    payslip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ps = db.query(Payslip).filter(Payslip.id == payslip_id).first()
    if not ps:
        raise HTTPException(status_code=404, detail="Payslip not found")
    my_emp = _resolve_employee_for_user(db, current_user)
    if ps.emp_id != my_emp.id and not _is_hr_or_admin(current_user):
        raise HTTPException(status_code=403, detail="Access denied to another employee's payslip")

    pdf_bytes = generate_payslip_pdf(ps)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=CPI_Payslip_{ps.id}.pdf"},
    )


@router.post("/hr/payslips/generate")
def generate_semi_monthly_payslips(
    payload: PayslipGeneratePayload,
    current_user: User = Depends(require_roles(["HR", "Approver"])),
    db: Session = Depends(get_db),
):
    if payload.month_num < 1 or payload.month_num > 12:
        raise HTTPException(status_code=400, detail="month_num must be 1..12")
    if payload.cutoff_number not in (1, 2):
        raise HTTPException(status_code=400, detail="cutoff_number must be 1 or 2")

    emps = db.query(Employee).all()
    created_count = 0
    for emp in emps:
        ps_id = f"PS-{payload.year}-{payload.month_num:02d}-C{payload.cutoff_number}-{emp.id}"
        if db.query(Payslip).filter(Payslip.id == ps_id).first():
            continue
        calc = _compute_ph_semi_monthly_payslip(emp, payload.year, payload.month_num, payload.cutoff_number)
        db.add(
            Payslip(
                id=ps_id,
                emp_id=emp.id,
                emp_name=emp.name,
                position=emp.role,
                dept=emp.dept,
                year=payload.year,
                month_num=payload.month_num,
                month_name=MONTH_NAMES[payload.month_num],
                cutoff_number=payload.cutoff_number,
                cutoff_label=calc["cutoff_label"],
                pay_date=calc["pay_date"],
                basic_salary_php=calc["basic_salary_php"],
                overtime_allowances_php=calc["overtime_allowances_php"],
                sss_php=calc["sss_php"],
                philhealth_php=calc["philhealth_php"],
                pagibig_php=calc["pagibig_php"],
                withholding_tax_php=calc["withholding_tax_php"],
                net_pay_php=calc["net_pay_php"],
                status="Paid",
            )
        )
        created_count += 1

    log_audit(
        db,
        current_user.name,
        "HR",
        "Semi-Monthly Payslips Generated",
        f"Generated {created_count} payslips for {MONTH_NAMES[payload.month_num]} {payload.year} Cutoff #{payload.cutoff_number}",
    )
    db.commit()
    return {
        "created_count": created_count,
        "month_name": MONTH_NAMES[payload.month_num],
        "cutoff_number": payload.cutoff_number,
    }


@router.get("/policies", response_model=List[HrPolicyMemoOut])
def list_policies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_employee_hub_seeded(db)
    return db.query(HrPolicyMemo).order_by(HrPolicyMemo.published_date.desc(), HrPolicyMemo.id.desc()).all()


@router.post("/policies", response_model=HrPolicyMemoOut)
async def publish_policy_memo(
    title: str = Form(...),
    category: str = Form("Company Policy"),
    summary: str = Form(""),
    content: str = Form(...),
    attachment: Optional[UploadFile] = File(None),
    current_user: User = Depends(require_roles(["HR", "Approver"])),
    db: Session = Depends(get_db),
):
    att_url = None
    att_name = ""
    if attachment is not None and attachment.filename:
        att_url, _ = await save_uploaded_file(attachment, subfolder="policies")
        att_name = attachment.filename

    cnt = db.query(HrPolicyMemo).count() + 1
    pol_id = f"POL-2026-{cnt:02d}"
    while db.query(HrPolicyMemo).filter(HrPolicyMemo.id == pol_id).first():
        cnt += 1
        pol_id = f"POL-2026-{cnt:02d}"

    pol = HrPolicyMemo(
        id=pol_id,
        title=title.strip(),
        category=category.strip(),
        summary=summary.strip() or content.strip()[:180],
        content=content.strip(),
        published_by=current_user.name,
        published_date=datetime.now().strftime("%Y-%m-%d"),
        attachment_url=att_url,
        attachment_name=att_name,
    )
    db.add(pol)
    push_notification(
        db,
        category="HR",
        title=f"New {pol.category}: {pol.title}",
        message=pol.summary,
        action_label="Read Memo",
        action_type="tab",
        action_target="employee-hub",
    )
    log_audit(db, current_user.name, "HR", "Policy Published", f"Published {pol.category}: {pol.title}")
    db.commit()
    db.refresh(pol)
    return pol
