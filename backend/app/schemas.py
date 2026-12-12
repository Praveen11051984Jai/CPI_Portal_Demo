import math
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, field_validator


def _coerce_float_zero(v: Any) -> float:
    if v is None or v == "":
        return 0.0
    try:
        f = float(v)
        return 0.0 if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return 0.0


def _coerce_float_none(v: Any) -> Optional[float]:
    if v is None or v == "":
        return None
    try:
        f = float(v)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return None


class CamelModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- Auth & Users ----
class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(CamelModel):
    id: int
    name: str
    username: str
    email: Optional[str] = None
    initials: str
    role: str
    approver: bool
    active: bool


class UserCreate(BaseModel):
    name: str
    username: str
    email: Optional[str] = None
    password: str = "cpi2026!"
    role: str
    approver: bool = False


class UserUpdate(BaseModel):
    role: Optional[str] = None
    approver: Optional[bool] = None
    active: Optional[bool] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- Settings ----
class SettingsOut(CamelModel):
    id: int
    comm_cruise: float
    remit_cruise: float
    comm_cfw: float
    remit_cfw: float
    comm_air: float
    remit_air: float
    comm_ncf: float
    remit_ncf: float
    remit_special: float
    default_agent_comm: float
    govt_taxes_usd: float
    roe: float
    full_payment_due_days: int
    max_due_days: int
    dashboard_highlight_days: int
    delete_personal_data_days: int
    keep_records_years: int
    idle_logout_minutes: int = 3
    map_deposit: str
    map_final: str
    map_additional: str
    passenger_copy_totals: str
    dining_text: str
    promo_conditions: str
    important_notes: str
    fixed_notes: str


class SettingsUpdate(BaseModel):
    comm_cruise: Optional[float] = None
    remit_cruise: Optional[float] = None
    comm_cfw: Optional[float] = None
    remit_cfw: Optional[float] = None
    comm_air: Optional[float] = None
    remit_air: Optional[float] = None
    comm_ncf: Optional[float] = None
    remit_ncf: Optional[float] = None
    remit_special: Optional[float] = None
    default_agent_comm: Optional[float] = None
    govt_taxes_usd: Optional[float] = None
    roe: Optional[float] = None
    full_payment_due_days: Optional[int] = None
    max_due_days: Optional[int] = None
    dashboard_highlight_days: Optional[int] = None
    delete_personal_data_days: Optional[int] = None
    keep_records_years: Optional[int] = None
    idle_logout_minutes: Optional[int] = None
    map_deposit: Optional[str] = None
    map_final: Optional[str] = None
    map_additional: Optional[str] = None
    passenger_copy_totals: Optional[str] = None
    dining_text: Optional[str] = None
    promo_conditions: Optional[str] = None
    important_notes: Optional[str] = None
    fixed_notes: Optional[str] = None


# ---- Per-Passenger & Payment Sheets ----
class BookingPassengerOut(CamelModel):
    id: int
    booking_code: str
    sheet_id: str
    sort_order: int
    full_name: str
    title: str = ""
    last_name: str = ""
    first_middle_name: str = ""
    orig_full_name: str = ""
    age_group: str
    dob: str
    address: str
    email: str
    phone: str
    member_number: str
    polar_opt: str
    stateroom_type: str
    bkg_date: str
    visa_ready: bool
    passport_url: Optional[str] = None
    visa_url: Optional[str] = None
    cruise_rate: float
    promo_discount: float = 0.0
    base_fare: float
    fcc_goodwill: float
    new_fare: float
    agent_comm_pct: float
    less_agt: float
    net_cruise: float
    cfw: float
    trfs: float
    pckgs: float
    flight_choice: float
    air_fees: float
    special_services: float = 0.0
    port_expenses: float
    ncf_amount: float = 0.0
    govt_taxes: float
    total_due: float
    dep_fcd: float
    full_paid: float
    balance_due: float
    comm_fare: float
    ttl_rmt_to_pcla: float
    gsa_rev: float
    onboard_credit: float
    orig_cruise_rate: float
    orig_port_expenses: float
    orig_govt_taxes: float
    raw_govt_taxes: float = 0.0
    raw_req_cruise_fees: float = 0.0
    princess_total_fare: float = 0.0


class BookingPassengerUpdate(BaseModel):
    full_name: Optional[str] = None
    title: Optional[str] = None
    last_name: Optional[str] = None
    first_middle_name: Optional[str] = None
    age_group: Optional[str] = None
    dob: Optional[str] = None
    address: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    member_number: Optional[str] = None
    polar_opt: Optional[str] = None
    stateroom_type: Optional[str] = None
    visa_ready: Optional[bool] = None
    cruise_rate: Optional[float] = None
    fcc_goodwill: Optional[float] = None
    agent_comm_pct: Optional[float] = None
    cfw: Optional[float] = None
    trfs: Optional[float] = None
    pckgs: Optional[float] = None
    flight_choice: Optional[float] = None
    air_fees: Optional[float] = None
    special_services: Optional[float] = None
    port_expenses: Optional[float] = None
    ncf_amount: Optional[float] = None
    govt_taxes: Optional[float] = None
    raw_govt_taxes: Optional[float] = None
    raw_req_cruise_fees: Optional[float] = None
    dep_fcd: Optional[float] = None
    full_paid: Optional[float] = None
    onboard_credit: Optional[float] = None
    change_reason: Optional[str] = None

    @field_validator(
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
        "raw_govt_taxes",
        "raw_req_cruise_fees",
        "dep_fcd",
        "full_paid",
        "onboard_credit",
        mode="before",
    )
    @classmethod
    def _clean_opt_floats(cls, v: Any) -> Optional[float]:
        return _coerce_float_none(v)


class SheetPrincessPaymentOut(CamelModel):
    id: int
    sheet_id: str
    pay_date: str
    booking_code: str
    rmtnce: float
    cc: float
    floating: float
    amount: float
    notes: str


class SheetPrincessPaymentCreate(BaseModel):
    pay_date: str
    booking_code: str
    rmtnce: float = 0.0
    cc: float = 0.0
    floating: float = 0.0
    amount: float = 0.0
    notes: str = ""


class SheetPrincessPaymentUpdate(BaseModel):
    pay_date: Optional[str] = None
    booking_code: Optional[str] = None
    rmtnce: Optional[float] = None
    cc: Optional[float] = None
    floating: Optional[float] = None
    amount: Optional[float] = None
    notes: Optional[str] = None


class SheetCpiPaymentOut(CamelModel):
    id: int
    sheet_id: str
    or_number: str
    description: str
    pay_date: str
    amount_usd: float
    entry_type: str


class SheetCpiPaymentCreate(BaseModel):
    or_number: str = ""
    description: str
    pay_date: str
    amount_usd: float
    entry_type: str = "Manual"


class PaymentSheetOut(CamelModel):
    id: str
    name: str
    subtitle: str
    handling_agent_phone: str = ""
    twid: str = ""
    prepared_by: str = ""
    voyage: str
    sailing_date: str
    ship: str
    bookings_count: int
    pax: int
    total_due: float
    paid: float
    balance: float
    comm_fare_total: float = 0.0
    ttl_rmt_to_pcla: float = 0.0
    gsa_rev_usd: float = 0.0
    roe: float = 55.0
    govt_tax_roundoff: float = 265.0
    less_remit_aol: float = 0.0
    full_payment_due: str
    due_note: str
    is_overdue: bool
    days_until_due: int
    status: str
    cancellation_schedule_json: str = "[]"
    bank_accounts_json: str = "[]"
    owner_agent: Optional[str] = None


class PaymentSheetUpdate(BaseModel):
    roe: Optional[float] = None
    govt_tax_roundoff: Optional[float] = None
    less_remit_aol: Optional[float] = None
    full_payment_due: Optional[str] = None
    prepared_by: Optional[str] = None
    cancellation_schedule_json: Optional[str] = None
    bank_accounts_json: Optional[str] = None


class BookingOut(CamelModel):
    code: str
    source: str
    sheet_id: str
    sheet_name: str
    group_code: str = ""
    issue_date: str = ""
    voyage: str
    sailing: str
    embarkation: str = ""
    disembarkation: str = ""
    ship: str
    cabin: str
    stateroom_type: str = ""
    handling_agent: str = ""
    beds: str = ""
    deck_group: str = ""
    ship_zone: str = ""
    passengers: str
    pii_purged: bool = False
    pax: int
    agent_comm_pct: float = 15.0
    ncf_comm_pct: float = 0.0
    ncf_remit_pct: float = 100.0
    cruise_comm_pct: Optional[float] = None
    cfw_comm_pct: Optional[float] = None
    air_comm_pct: Optional[float] = None
    promo_code: str = ""
    promo_discount_type: str = "amount"
    promo_discount_value: float = 0.0
    promo_terms: str = ""
    owner_agent: Optional[str] = None
    total_due: float
    paid: float
    balance: float
    due_date: str
    due_note: str
    is_overdue: bool
    status: str
    deposit_due_amount: Optional[float] = None
    deposit_due_date: str = ""
    deposit_received: bool = False
    final_payment_paid: bool = False
    remitted_to_pcla: bool = False
    remittance_date: str = ""
    remittance_ref: str = ""
    remittance_channel: str = ""
    visa_ready: int
    visa_total: int
    cancelled: bool
    confirmation_pdf_url: Optional[str] = None
    cancellations_json: str = "[]"
    itinerary_json: str = "[]"
    additional_notes: str = ""
    checklist_json: str = "[]"
    internal_roe: float = 60.0
    original_extracted_json: str = "{}"
    corrected_values_json: str = "{}"
    calculation_snapshot_json: str = "{}"


class BookingUpdate(BaseModel):
    sheet_id: Optional[str] = None
    source: Optional[str] = None
    voyage: Optional[str] = None
    ship: Optional[str] = None
    sailing: Optional[str] = None
    cabin: Optional[str] = None
    stateroom_type: Optional[str] = None
    handling_agent: Optional[str] = None
    agent_comm_pct: Optional[float] = None
    ncf_comm_pct: Optional[float] = None
    ncf_remit_pct: Optional[float] = None
    cruise_comm_pct: Optional[float] = None
    cfw_comm_pct: Optional[float] = None
    air_comm_pct: Optional[float] = None
    promo_code: Optional[str] = None
    promo_discount_type: Optional[str] = None
    promo_discount_value: Optional[float] = None
    promo_terms: Optional[str] = None
    due_date: Optional[str] = None
    cancelled: Optional[bool] = None
    status: Optional[str] = None
    change_reason: Optional[str] = None


class BookingPassengerBulkItem(BaseModel):
    id: Optional[int] = None
    full_name: str = ""
    title: str = ""
    last_name: str = ""
    first_middle_name: str = ""
    age_group: str = "Adult"
    dob: str = ""
    address: str = ""
    email: str = ""
    phone: str = ""
    member_number: str = ""
    polar_opt: str = ""
    stateroom_type: str = ""
    visa_ready: bool = False
    cruise_rate: float = 0.0
    fcc_goodwill: float = 0.0
    agent_comm_pct: Optional[float] = None
    cfw: float = 0.0
    trfs: float = 0.0
    pckgs: float = 0.0
    flight_choice: float = 0.0
    air_fees: float = 0.0
    special_services: float = 0.0
    port_expenses: float = 0.0
    ncf_amount: float = 0.0
    govt_taxes: float = 0.0
    raw_govt_taxes: float = 0.0
    raw_req_cruise_fees: float = 0.0
    dep_fcd: float = 0.0
    full_paid: float = 0.0
    onboard_credit: float = 0.0

    @field_validator("id", mode="before")
    @classmethod
    def _clean_id(cls, v: Any) -> Optional[int]:
        if v is None or v == "":
            return None
        return int(v)

    @field_validator("agent_comm_pct", mode="before")
    @classmethod
    def _clean_agent_comm(cls, v: Any) -> Optional[float]:
        return _coerce_float_none(v)

    @field_validator(
        "cruise_rate",
        "fcc_goodwill",
        "cfw",
        "trfs",
        "pckgs",
        "flight_choice",
        "air_fees",
        "special_services",
        "port_expenses",
        "ncf_amount",
        "govt_taxes",
        "raw_govt_taxes",
        "raw_req_cruise_fees",
        "dep_fcd",
        "full_paid",
        "onboard_credit",
        mode="before",
    )
    @classmethod
    def _clean_floats(cls, v: Any) -> float:
        return _coerce_float_zero(v)


class BookingFullUpdate(BaseModel):
    sheet_id: Optional[str] = None
    source: Optional[str] = None
    voyage: Optional[str] = None
    ship: Optional[str] = None
    sailing: Optional[str] = None
    cabin: Optional[str] = None
    stateroom_type: Optional[str] = None
    handling_agent: Optional[str] = None
    agent_comm_pct: Optional[float] = None
    ncf_comm_pct: Optional[float] = None
    ncf_remit_pct: Optional[float] = None
    cruise_comm_pct: Optional[float] = None
    cfw_comm_pct: Optional[float] = None
    air_comm_pct: Optional[float] = None
    embarkation: Optional[str] = None
    disembarkation: Optional[str] = None
    ncf_per_pax: Optional[float] = None
    promo_code: Optional[str] = None
    promo_discount_type: Optional[str] = None
    promo_discount_value: Optional[float] = None
    promo_terms: Optional[str] = None
    due_date: Optional[str] = None
    deposit_due_date: Optional[str] = None
    cancellations_json: Optional[str] = None
    itinerary_json: Optional[str] = None
    additional_notes: Optional[str] = None
    checklist_json: Optional[str] = None
    internal_roe: Optional[float] = None
    cancelled: Optional[bool] = None
    status: Optional[str] = None
    change_reason: Optional[str] = None
    sheet_roe: Optional[float] = None
    passengers_list: List[BookingPassengerBulkItem] = []

    @field_validator(
        "agent_comm_pct",
        "ncf_comm_pct",
        "ncf_remit_pct",
        "ncf_per_pax",
        "cruise_comm_pct",
        "cfw_comm_pct",
        "air_comm_pct",
        "promo_discount_value",
        "sheet_roe",
        "internal_roe",
        mode="before",
    )
    @classmethod
    def _clean_booking_opt_floats(cls, v: Any) -> Optional[float]:
        return _coerce_float_none(v)


class BookingCpiPaymentOut(CamelModel):
    id: int
    booking_code: str
    pay_date: str
    description: str
    mode_of_payment: str
    amount_usd: float
    proof_url: Optional[str] = None


class BookingCpiPaymentCreate(BaseModel):
    pay_date: str
    description: str
    mode_of_payment: str = "Bank Deposit"
    amount_usd: float


class BookingPclaxPaymentOut(CamelModel):
    id: int
    booking_code: str
    pay_date: str
    description: str
    mode_of_payment: str
    amount_usd: float
    proof_url: Optional[str] = None


class BookingPclaxPaymentCreate(BaseModel):
    pay_date: str
    description: str
    mode_of_payment: str = "Company CC - GJN"
    amount_usd: float


class BookingCreate(BaseModel):
    code: str
    sheet_id: str
    source: str = "Agent"
    cabin: str
    passengers: str
    pax: int = 2
    total_due: float
    agent_comm_pct: float = 15.0
    promo_code: str = ""
    promo_discount_type: str = "amount"
    promo_discount_value: float = 0.0
    promo_terms: str = ""
    ncf_per_pax: float = 0.0
    passenger_items: Optional[List[dict[str, Any]]] = None


class VisaUpdate(BaseModel):
    delta: int


class FieldChangeLogOut(CamelModel):
    id: int
    entity_type: str
    entity_id: str
    field_name: str
    old_value: str
    new_value: str
    orig_pdf_value: str = ""
    changed_by: str
    changed_at: str
    reason: str = ""
    metadata_json: str = "{}"


# ---- Voyage Availability & Cabin Search ----
class VoyageCabinOut(CamelModel):
    id: int
    voyage: str
    ship: str
    destination: str
    sailing_date: str
    embarkation: str
    disembarkation: str
    cabin_number: str
    category: str
    deck: str
    zone: str
    max_berths: int
    base_fare_usd: float
    ncf_usd: float
    taxes_usd: float
    status: str
    notes: str


class VoyageCabinCreate(BaseModel):
    voyage: str
    ship: str
    destination: str
    sailing_date: str
    embarkation: str = ""
    disembarkation: str = ""
    cabin_number: str
    category: str
    deck: str = "Middle"
    zone: str = "Mid-Ship"
    max_berths: int = 2
    base_fare_usd: float = 0.0
    ncf_usd: float = 0.0
    taxes_usd: float = 0.0
    status: str = "Available"
    notes: str = ""


class VoyageCabinStatusUpdate(BaseModel):
    status: str


# ---- Payment Requests ----
class PaymentRequestOut(CamelModel):
    id: str
    booking_code: str
    sheet_id: str
    sheet_name: str
    type: str
    mode: str
    column: str
    amount_scope: str = "Per Booking"
    passenger_id: Optional[int] = None
    is_refund: bool = False
    amount_usd: float
    date: str
    submitted_by: str
    status: str
    notes: str
    reject_reason: str
    proof_url: Optional[str] = None
    approved_by: Optional[str] = None
    posted_by: Optional[str] = None
    or_number: Optional[str] = None
    payment_date: Optional[str] = None
    owner_agent: Optional[str] = None


class PaymentRequestCreate(BaseModel):
    booking_code: str
    type: str
    mode: str
    column: str
    amount_usd: float
    amount_scope: str = "Per Booking"
    passenger_id: Optional[int] = None
    is_refund: bool = False
    notes: str = ""


class RejectPaymentRequest(BaseModel):
    reason: str


class PostPaymentPayload(BaseModel):
    or_number: str
    payment_date: str


class FinanceBookingDatesUpdate(BaseModel):
    final_payment_due_date: Optional[str] = None
    deposit_due_amount: Optional[float] = None
    deposit_due_date: Optional[str] = None


class FinanceReceivePaymentPayload(BaseModel):
    payment_stage: str  # deposit | final
    amount_received: float
    payment_mode: str = "FCD"
    bank_account: str = "BPI"
    or_number: str
    date_paid: str
    notes: str = ""


class FinanceRemitPclaPayload(BaseModel):
    remittance_date: str
    reference_number: str
    channel: str = "RMTNCE"  # RMTNCE | CC | FLOATING
    amount_usd: Optional[float] = None
    notes: str = ""


# ---- Leads (CRM) ----
class LeadNoteOut(CamelModel):
    id: int
    date: str
    text: str
    author: str


class LeadOut(CamelModel):
    id: str
    name: str
    email: str
    phone: str
    source: str
    voyage: str
    sheet_id: str
    pax: int
    est_value_usd: float
    next_follow_up: str
    temp: str
    stage: str
    assigned_rep: str
    converted_booking_code: Optional[str] = None
    owner_agent: Optional[str] = None
    notes: List[LeadNoteOut] = []


class LeadCreate(BaseModel):
    name: str
    email: str
    phone: str
    source: str
    sheet_id: str
    assigned_rep: str
    temp: str = "Warm"
    pax: int = 2
    est_value_usd: float = 4800.0
    next_follow_up: str = "2026-12-08"


class LeadStageUpdate(BaseModel):
    stage: str


class LeadNoteCreate(BaseModel):
    text: str


# ---- HR ----
class EmployeeOut(CamelModel):
    id: str
    username: Optional[str] = None
    name: str
    role: str
    dept: str
    email: str
    phone: str
    join_date: str
    base_salary_php: float
    comm_php: float
    deductions_php: float
    leave_total_credits: float = 10.0
    leave_used_days: float = 0.0
    status: str
    attendance: str
    check_in: str
    payroll_status: str


class EmployeeCreate(BaseModel):
    name: str
    role: str
    dept: str
    email: str
    phone: str = "+63 917 555 0199"
    base_salary_php: float = 45000.0


class LeaveRequestOut(CamelModel):
    id: str
    emp_id: str
    emp_name: str
    type: str
    dates: str
    start_date: str = ""
    end_date: str = ""
    days: int
    days_requested: float = 1.0
    submitted_on: str = ""
    reason: str
    status: str
    decided_by: Optional[str] = None


class LeaveRequestCreate(BaseModel):
    emp_id: str
    type: str
    dates: str
    days: int = 1
    reason: str


class LeaveDecision(BaseModel):
    decision: str


class OnboardingItemOut(CamelModel):
    id: int
    title: str
    done: bool
    sort_order: int


class LeaveHubSubmit(BaseModel):
    leave_type: str  # Vacation | Sick | Emergency | Undertime
    start_date: str
    end_date: str
    days_requested: float
    reason: str = ""


class AttendanceLogOut(CamelModel):
    id: int
    emp_id: str
    work_date: str
    time_in: str
    time_out: str
    status: str
    notes: str = ""


class AttendanceActionPayload(BaseModel):
    notes: str = ""


class PayslipOut(CamelModel):
    id: str
    emp_id: str
    emp_name: str
    position: str
    dept: str
    year: int
    month_num: int
    month_name: str
    cutoff_number: int
    cutoff_label: str
    pay_date: str
    basic_salary_php: float
    overtime_allowances_php: float
    sss_php: float
    philhealth_php: float
    pagibig_php: float
    withholding_tax_php: float
    net_pay_php: float
    status: str


class PayslipGeneratePayload(BaseModel):
    year: int = 2026
    month_num: int
    cutoff_number: int = 1


class HrPolicyMemoOut(CamelModel):
    id: str
    title: str
    category: str
    summary: str
    content: str
    published_by: str
    published_date: str
    attachment_url: Optional[str] = None
    attachment_name: str = ""


# ---- Admin / NCF / Notifications / Logs ----
class NcfRateOut(CamelModel):
    voyage: str
    ncf_usd: float


class NcfRateCreate(BaseModel):
    voyage: str
    ncf_usd: float


class NotificationOut(CamelModel):
    id: str
    category: str
    title: str
    message: str
    time_label: str
    read: bool
    action_label: str
    action_type: str
    action_target: str


class AuditLogOut(CamelModel):
    id: int
    time: str
    user: str
    category: str
    action: str
    details: str
