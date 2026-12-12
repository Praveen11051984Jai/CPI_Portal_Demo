from datetime import date, datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    initials: Mapped[str] = mapped_column(String(10), nullable=False, default="US")
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False)
    approver: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)


class SystemSettings(Base):
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    comm_cruise: Mapped[float] = mapped_column(Float, default=25.0)
    remit_cruise: Mapped[float] = mapped_column(Float, default=75.0)
    comm_cfw: Mapped[float] = mapped_column(Float, default=10.0)
    remit_cfw: Mapped[float] = mapped_column(Float, default=90.0)
    comm_air: Mapped[float] = mapped_column(Float, default=5.0)
    remit_air: Mapped[float] = mapped_column(Float, default=95.0)
    comm_ncf: Mapped[float] = mapped_column(Float, default=0.0)
    remit_ncf: Mapped[float] = mapped_column(Float, default=100.0)
    remit_special: Mapped[float] = mapped_column(Float, default=100.0)
    default_agent_comm: Mapped[float] = mapped_column(Float, default=15.0)
    govt_taxes_usd: Mapped[float] = mapped_column(Float, default=265.0)
    roe: Mapped[float] = mapped_column(Float, default=55.0)
    full_payment_due_days: Mapped[int] = mapped_column(Integer, default=90)
    max_due_days: Mapped[int] = mapped_column(Integer, default=120)
    dashboard_highlight_days: Mapped[int] = mapped_column(Integer, default=15)
    delete_personal_data_days: Mapped[int] = mapped_column(Integer, default=90)
    keep_records_years: Mapped[int] = mapped_column(Integer, default=10)
    idle_logout_minutes: Mapped[int] = mapped_column(Integer, default=3)
    map_deposit: Mapped[str] = mapped_column(String(50), default="DEP (FCD)")
    map_final: Mapped[str] = mapped_column(String(50), default="FULL")
    map_additional: Mapped[str] = mapped_column(String(50), default="FULL")
    passenger_copy_totals: Mapped[str] = mapped_column(String(120), default="Gross (cruise rate, no agent comm)")
    dining_text: Mapped[str] = mapped_column(Text, default="Use the Princess Cruises App to select dining options")
    promo_conditions: Mapped[str] = mapped_column(Text, default="")
    important_notes: Mapped[str] = mapped_column(Text, default="")
    fixed_notes: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class PaymentSheet(Base):
    __tablename__ = "payment_sheets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    handling_agent_phone: Mapped[str] = mapped_column(String(60), default="0917-504-0328")
    twid: Mapped[str] = mapped_column(String(30), default="AB9")
    prepared_by: Mapped[str] = mapped_column(String(80), default="MAE")
    voyage: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    sailing_date: Mapped[str] = mapped_column(String(40), nullable=False)
    sailing_dt: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    ship: Mapped[str] = mapped_column(String(100), nullable=False)
    bookings_count: Mapped[int] = mapped_column(Integer, default=0)
    pax: Mapped[int] = mapped_column(Integer, default=0)
    total_due: Mapped[float] = mapped_column(Float, default=0.0)
    paid: Mapped[float] = mapped_column(Float, default=0.0)
    balance: Mapped[float] = mapped_column(Float, default=0.0)
    comm_fare_total: Mapped[float] = mapped_column(Float, default=0.0)
    ttl_rmt_to_pcla: Mapped[float] = mapped_column(Float, default=0.0)
    gsa_rev_usd: Mapped[float] = mapped_column(Float, default=0.0)
    roe: Mapped[float] = mapped_column(Float, default=55.0)
    govt_tax_roundoff: Mapped[float] = mapped_column(Float, default=265.0)
    less_remit_aol: Mapped[float] = mapped_column(Float, default=0.0)
    full_payment_due: Mapped[str] = mapped_column(String(40), nullable=False)
    due_note: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    is_overdue: Mapped[bool] = mapped_column(Boolean, default=False)
    days_until_due: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(80), default="Open")
    cancellation_schedule_json: Mapped[str] = mapped_column(Text, default="[]")
    bank_accounts_json: Mapped[str] = mapped_column(Text, default="[]")
    owner_agent: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    created_by_user_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    bookings: Mapped[list["Booking"]] = relationship(back_populates="sheet")
    passenger_rows: Mapped[list["BookingPassenger"]] = relationship(
        back_populates="sheet", order_by="BookingPassenger.id"
    )
    princess_payments: Mapped[list["SheetPrincessPayment"]] = relationship(
        back_populates="sheet", cascade="all, delete-orphan", order_by="SheetPrincessPayment.id"
    )
    cpi_payments: Mapped[list["SheetCpiPayment"]] = relationship(
        back_populates="sheet", cascade="all, delete-orphan", order_by="SheetCpiPayment.id"
    )


class Booking(Base):
    __tablename__ = "bookings"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    source: Mapped[str] = mapped_column(String(32), default="Agent")  # Direct, Lead, Agent
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id"), nullable=False, index=True)
    sheet_name: Mapped[str] = mapped_column(String(200), nullable=False)
    group_code: Mapped[str] = mapped_column(String(80), default="TN0 / Cruise Professionals Inc")
    issue_date: Mapped[str] = mapped_column(String(40), default="")
    voyage: Mapped[str] = mapped_column(String(40), nullable=False)
    sailing: Mapped[str] = mapped_column(String(40), nullable=False)
    sailing_dt: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    embarkation: Mapped[str] = mapped_column(String(150), default="")
    disembarkation: Mapped[str] = mapped_column(String(150), default="")
    ship: Mapped[str] = mapped_column(String(100), nullable=False)
    cabin: Mapped[str] = mapped_column(String(100), nullable=False)
    stateroom_type: Mapped[str] = mapped_column(String(60), default="")
    handling_agent: Mapped[str] = mapped_column(String(150), default="")
    beds: Mapped[str] = mapped_column(String(80), default="")
    deck_group: Mapped[str] = mapped_column(String(60), default="")
    ship_zone: Mapped[str] = mapped_column(String(60), default="")
    passengers: Mapped[str] = mapped_column(Text, nullable=False)
    pii_purged: Mapped[bool] = mapped_column(Boolean, default=False)
    pii_purged_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    pax: Mapped[int] = mapped_column(Integer, default=1)
    agent_comm_pct: Mapped[float] = mapped_column(Float, default=15.0)
    ncf_comm_pct: Mapped[float] = mapped_column(Float, default=0.0)
    ncf_remit_pct: Mapped[float] = mapped_column(Float, default=100.0)
    cruise_comm_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=None)
    cfw_comm_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=None)
    air_comm_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=None)
    promo_code: Mapped[str] = mapped_column(String(100), default="")
    promo_discount_type: Mapped[str] = mapped_column(String(20), default="amount")  # amount | percent
    promo_discount_value: Mapped[float] = mapped_column(Float, default=0.0)
    promo_terms: Mapped[str] = mapped_column(Text, default="")
    owner_agent: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    created_by_user_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    total_due: Mapped[float] = mapped_column(Float, default=0.0)
    paid: Mapped[float] = mapped_column(Float, default=0.0)
    balance: Mapped[float] = mapped_column(Float, default=0.0)
    due_date: Mapped[str] = mapped_column(String(40), nullable=False)
    due_note: Mapped[str] = mapped_column(String(80), default="")
    is_overdue: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(80), default="Open")
    deposit_due_amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=None)
    deposit_due_date: Mapped[str] = mapped_column(String(40), default="")
    deposit_received: Mapped[bool] = mapped_column(Boolean, default=False)
    final_payment_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    remitted_to_pcla: Mapped[bool] = mapped_column(Boolean, default=False)
    remittance_date: Mapped[str] = mapped_column(String(40), default="")
    remittance_ref: Mapped[str] = mapped_column(String(80), default="")
    remittance_channel: Mapped[str] = mapped_column(String(30), default="")
    visa_ready: Mapped[int] = mapped_column(Integer, default=0)
    visa_total: Mapped[int] = mapped_column(Integer, default=1)
    cancelled: Mapped[bool] = mapped_column(Boolean, default=False)
    confirmation_pdf_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    cancellations_json: Mapped[str] = mapped_column(Text, default="[]")
    itinerary_json: Mapped[str] = mapped_column(Text, default="[]")
    additional_notes: Mapped[str] = mapped_column(Text, default="")
    checklist_json: Mapped[str] = mapped_column(Text, default="[]")
    internal_roe: Mapped[float] = mapped_column(Float, default=60.0)
    original_extracted_json: Mapped[str] = mapped_column(Text, default="{}")
    corrected_values_json: Mapped[str] = mapped_column(Text, default="{}")
    calculation_snapshot_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    sheet: Mapped["PaymentSheet"] = relationship(back_populates="bookings")
    passenger_rows: Mapped[list["BookingPassenger"]] = relationship(
        back_populates="booking", cascade="all, delete-orphan", order_by="BookingPassenger.sort_order"
    )
    cpi_ledger_rows: Mapped[list["BookingCpiPayment"]] = relationship(
        back_populates="booking", cascade="all, delete-orphan", order_by="BookingCpiPayment.id"
    )
    pclax_ledger_rows: Mapped[list["BookingPclaxPayment"]] = relationship(
        back_populates="booking", cascade="all, delete-orphan", order_by="BookingPclaxPayment.id"
    )


class BookingPassenger(Base):
    __tablename__ = "booking_passengers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    booking_code: Mapped[str] = mapped_column(String(32), ForeignKey("bookings.code", ondelete="CASCADE"), nullable=False, index=True)
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id"), nullable=False, index=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=1)

    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    title: Mapped[str] = mapped_column(String(20), default="")
    last_name: Mapped[str] = mapped_column(String(100), default="")
    first_middle_name: Mapped[str] = mapped_column(String(120), default="")
    orig_full_name: Mapped[str] = mapped_column(String(200), default="")
    age_group: Mapped[str] = mapped_column(String(30), default="Adult")
    dob: Mapped[str] = mapped_column(String(30), default="")
    address: Mapped[str] = mapped_column(String(255), default="")
    email: Mapped[str] = mapped_column(String(150), default="")
    phone: Mapped[str] = mapped_column(String(60), default="")
    member_number: Mapped[str] = mapped_column(String(50), default="")
    polar_opt: Mapped[str] = mapped_column(String(40), default="")
    stateroom_type: Mapped[str] = mapped_column(String(60), default="")
    bkg_date: Mapped[str] = mapped_column(String(30), default="")
    visa_ready: Mapped[bool] = mapped_column(Boolean, default=False)
    passport_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    visa_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    # Editable Excel Pricing Columns
    cruise_rate: Mapped[float] = mapped_column(Float, default=0.0)         # H
    promo_discount: Mapped[float] = mapped_column(Float, default=0.0)      # Dynamic Promo adjustment
    base_fare: Mapped[float] = mapped_column(Float, default=0.0)
    fcc_goodwill: Mapped[float] = mapped_column(Float, default=0.0)        # I
    new_fare: Mapped[float] = mapped_column(Float, default=0.0)            # J = H + I
    agent_comm_pct: Mapped[float] = mapped_column(Float, default=15.0)     # K6
    less_agt: Mapped[float] = mapped_column(Float, default=0.0)            # K = -J * pct
    net_cruise: Mapped[float] = mapped_column(Float, default=0.0)          # L = H + K
    cfw: Mapped[float] = mapped_column(Float, default=0.0)                 # M
    trfs: Mapped[float] = mapped_column(Float, default=0.0)                # N
    pckgs: Mapped[float] = mapped_column(Float, default=0.0)               # O
    flight_choice: Mapped[float] = mapped_column(Float, default=0.0)       # P
    air_fees: Mapped[float] = mapped_column(Float, default=0.0)            # Q
    special_services: Mapped[float] = mapped_column(Float, default=0.0)    # Special Services (100% remit)
    port_expenses: Mapped[float] = mapped_column(Float, default=0.0)       # R (PORT EXPNSES)
    ncf_amount: Mapped[float] = mapped_column(Float, default=0.0)          # Separate NCF pricing item
    govt_taxes: Mapped[float] = mapped_column(Float, default=0.0)          # S
    total_due: Mapped[float] = mapped_column(Float, default=0.0)           # T = SUM(L:S)
    dep_fcd: Mapped[float] = mapped_column(Float, default=0.0)             # U (negative when paid)
    full_paid: Mapped[float] = mapped_column(Float, default=0.0)           # V (negative when paid)
    balance_due: Mapped[float] = mapped_column(Float, default=0.0)         # W = T + U + V
    comm_fare: Mapped[float] = mapped_column(Float, default=0.0)           # X = J
    ttl_rmt_to_pcla: Mapped[float] = mapped_column(Float, default=0.0)     # Y
    gsa_rev: Mapped[float] = mapped_column(Float, default=0.0)             # Z = T - Y
    onboard_credit: Mapped[float] = mapped_column(Float, default=0.0)

    # Original PDF extracted values (immutable audit comparison)
    orig_cruise_rate: Mapped[float] = mapped_column(Float, default=0.0)
    orig_port_expenses: Mapped[float] = mapped_column(Float, default=0.0)
    orig_govt_taxes: Mapped[float] = mapped_column(Float, default=0.0)
    raw_govt_taxes: Mapped[float] = mapped_column(Float, default=0.0)
    raw_req_cruise_fees: Mapped[float] = mapped_column(Float, default=0.0)
    princess_total_fare: Mapped[float] = mapped_column(Float, default=0.0)

    booking: Mapped["Booking"] = relationship(back_populates="passenger_rows")
    sheet: Mapped["PaymentSheet"] = relationship(back_populates="passenger_rows")


class BookingCpiPayment(Base):
    __tablename__ = "booking_cpi_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    booking_code: Mapped[str] = mapped_column(String(32), ForeignKey("bookings.code", ondelete="CASCADE"), nullable=False, index=True)
    pay_date: Mapped[str] = mapped_column(String(30), nullable=False)
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    mode_of_payment: Mapped[str] = mapped_column(String(60), default="Bank Deposit")
    amount_usd: Mapped[float] = mapped_column(Float, default=0.0)
    proof_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    booking: Mapped["Booking"] = relationship(back_populates="cpi_ledger_rows")


class BookingPclaxPayment(Base):
    __tablename__ = "booking_pclax_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    booking_code: Mapped[str] = mapped_column(String(32), ForeignKey("bookings.code", ondelete="CASCADE"), nullable=False, index=True)
    pay_date: Mapped[str] = mapped_column(String(30), nullable=False)
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    mode_of_payment: Mapped[str] = mapped_column(String(60), default="Company CC - GJN")
    amount_usd: Mapped[float] = mapped_column(Float, default=0.0)
    proof_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    booking: Mapped["Booking"] = relationship(back_populates="pclax_ledger_rows")


class SheetPrincessPayment(Base):
    __tablename__ = "sheet_princess_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id", ondelete="CASCADE"), nullable=False, index=True)
    pay_date: Mapped[str] = mapped_column(String(30), nullable=False)
    booking_code: Mapped[str] = mapped_column(String(32), nullable=False)
    rmtnce: Mapped[float] = mapped_column(Float, default=0.0)
    cc: Mapped[float] = mapped_column(Float, default=0.0)
    floating: Mapped[float] = mapped_column(Float, default=0.0)
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    notes: Mapped[str] = mapped_column(String(200), default="")

    sheet: Mapped["PaymentSheet"] = relationship(back_populates="princess_payments")


class SheetCpiPayment(Base):
    __tablename__ = "sheet_cpi_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id", ondelete="CASCADE"), nullable=False, index=True)
    or_number: Mapped[str] = mapped_column(String(80), default="")
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    pay_date: Mapped[str] = mapped_column(String(30), nullable=False)
    amount_usd: Mapped[float] = mapped_column(Float, default=0.0)
    entry_type: Mapped[str] = mapped_column(String(30), default="Manual")  # Manual | Adjustment

    sheet: Mapped["PaymentSheet"] = relationship(back_populates="cpi_payments")


class VoyageCabin(Base):
    __tablename__ = "voyage_cabins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    voyage: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    ship: Mapped[str] = mapped_column(String(100), nullable=False)
    destination: Mapped[str] = mapped_column(String(200), nullable=False)
    sailing_date: Mapped[str] = mapped_column(String(40), nullable=False)
    embarkation: Mapped[str] = mapped_column(String(120), default="")
    disembarkation: Mapped[str] = mapped_column(String(120), default="")
    cabin_number: Mapped[str] = mapped_column(String(40), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    deck: Mapped[str] = mapped_column(String(40), default="Middle")
    zone: Mapped[str] = mapped_column(String(60), default="Mid-Ship")
    max_berths: Mapped[int] = mapped_column(Integer, default=2)
    base_fare_usd: Mapped[float] = mapped_column(Float, default=0.0)
    ncf_usd: Mapped[float] = mapped_column(Float, default=0.0)
    taxes_usd: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(30), default="Available")  # Available, Hold, Booked
    notes: Mapped[str] = mapped_column(String(200), default="")


class FieldChangeLog(Base):
    __tablename__ = "field_change_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    field_name: Mapped[str] = mapped_column(String(100), nullable=False)
    old_value: Mapped[str] = mapped_column(Text, default="")
    new_value: Mapped[str] = mapped_column(Text, default="")
    orig_pdf_value: Mapped[str] = mapped_column(Text, default="")
    changed_by: Mapped[str] = mapped_column(String(150), nullable=False)
    changed_at: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="")
    metadata_json: Mapped[str] = mapped_column(Text, default="{}")


class PaymentRequest(Base):
    __tablename__ = "payment_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    booking_code: Mapped[str] = mapped_column(String(32), ForeignKey("bookings.code"), nullable=False, index=True)
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id"), nullable=False, index=True)
    sheet_name: Mapped[str] = mapped_column(String(200), nullable=False)
    type: Mapped[str] = mapped_column(String(40), nullable=False)       # Deposit, Final, Additional, Refund
    mode: Mapped[str] = mapped_column(String(40), nullable=False)       # FCC, FCD, Cash, Credit Card, Bank Transfer
    column: Mapped[str] = mapped_column(String(40), nullable=False)     # DEP (FCD), FULL
    amount_scope: Mapped[str] = mapped_column(String(30), default="Per Booking")  # Per Booking | Per Guest
    passenger_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_refund: Mapped[bool] = mapped_column(Boolean, default=False)
    amount_usd: Mapped[float] = mapped_column(Float, nullable=False)
    date: Mapped[str] = mapped_column(String(20), nullable=False)
    submitted_by: Mapped[str] = mapped_column(String(150), nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="Pending")
    notes: Mapped[str] = mapped_column(Text, default="")
    reject_reason: Mapped[str] = mapped_column(Text, default="")
    proof_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    posted_by: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    or_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    payment_date: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    posted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    owner_agent: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    created_by_user_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Lead(Base):
    __tablename__ = "leads"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    email: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(60), nullable=False)
    source: Mapped[str] = mapped_column(String(60), nullable=False)
    voyage: Mapped[str] = mapped_column(String(160), nullable=False)
    sheet_id: Mapped[str] = mapped_column(String(64), ForeignKey("payment_sheets.id"), nullable=False)
    pax: Mapped[int] = mapped_column(Integer, default=2)
    est_value_usd: Mapped[float] = mapped_column(Float, default=0.0)
    next_follow_up: Mapped[str] = mapped_column(String(30), nullable=False)
    temp: Mapped[str] = mapped_column(String(20), default="Warm")
    stage: Mapped[str] = mapped_column(String(40), default="New Inquiry")
    assigned_rep: Mapped[str] = mapped_column(String(100), nullable=False)
    converted_booking_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    owner_agent: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    created_by_user_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    notes: Mapped[list["LeadNote"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan", order_by="LeadNote.id.desc()"
    )


class LeadNote(Base):
    __tablename__ = "lead_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    lead_id: Mapped[str] = mapped_column(String(32), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False)
    date: Mapped[str] = mapped_column(String(30), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    author: Mapped[str] = mapped_column(String(120), default="System")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    lead: Mapped["Lead"] = relationship(back_populates="notes")


class Employee(Base):
    __tablename__ = "employees"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    username: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(120), nullable=False)
    dept: Mapped[str] = mapped_column(String(80), nullable=False)
    email: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(60), nullable=False)
    join_date: Mapped[str] = mapped_column(String(30), nullable=False)
    base_salary_php: Mapped[float] = mapped_column(Float, default=0.0)
    comm_php: Mapped[float] = mapped_column(Float, default=0.0)
    deductions_php: Mapped[float] = mapped_column(Float, default=0.0)
    leave_total_credits: Mapped[float] = mapped_column(Float, default=10.0)
    leave_used_days: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(40), default="Active")
    attendance: Mapped[str] = mapped_column(String(40), default="Present")
    check_in: Mapped[str] = mapped_column(String(30), default="09:00 AM")
    payroll_status: Mapped[str] = mapped_column(String(30), default="Pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    emp_id: Mapped[str] = mapped_column(String(32), ForeignKey("employees.id"), nullable=False)
    emp_name: Mapped[str] = mapped_column(String(150), nullable=False)
    type: Mapped[str] = mapped_column(String(40), nullable=False)
    dates: Mapped[str] = mapped_column(String(100), nullable=False)
    start_date: Mapped[str] = mapped_column(String(30), default="")
    end_date: Mapped[str] = mapped_column(String(30), default="")
    days: Mapped[int] = mapped_column(Integer, default=1)
    days_requested: Mapped[float] = mapped_column(Float, default=1.0)
    submitted_on: Mapped[str] = mapped_column(String(30), default="")
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="Pending")
    decided_by: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class AttendanceLog(Base):
    __tablename__ = "attendance_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    emp_id: Mapped[str] = mapped_column(String(32), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    work_date: Mapped[str] = mapped_column(String(20), nullable=False)
    time_in: Mapped[str] = mapped_column(String(30), default="")
    time_out: Mapped[str] = mapped_column(String(30), default="")
    status: Mapped[str] = mapped_column(String(40), default="Present")
    notes: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Payslip(Base):
    __tablename__ = "payslips"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    emp_id: Mapped[str] = mapped_column(String(32), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    emp_name: Mapped[str] = mapped_column(String(150), nullable=False)
    position: Mapped[str] = mapped_column(String(120), default="")
    dept: Mapped[str] = mapped_column(String(80), default="")
    year: Mapped[int] = mapped_column(Integer, default=2026)
    month_num: Mapped[int] = mapped_column(Integer, nullable=False)
    month_name: Mapped[str] = mapped_column(String(20), nullable=False)
    cutoff_number: Mapped[int] = mapped_column(Integer, nullable=False)  # 1 or 2
    cutoff_label: Mapped[str] = mapped_column(String(60), nullable=False)
    pay_date: Mapped[str] = mapped_column(String(30), nullable=False)
    basic_salary_php: Mapped[float] = mapped_column(Float, default=0.0)
    overtime_allowances_php: Mapped[float] = mapped_column(Float, default=0.0)
    sss_php: Mapped[float] = mapped_column(Float, default=0.0)
    philhealth_php: Mapped[float] = mapped_column(Float, default=0.0)
    pagibig_php: Mapped[float] = mapped_column(Float, default=0.0)
    withholding_tax_php: Mapped[float] = mapped_column(Float, default=0.0)
    net_pay_php: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(30), default="Paid")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class HrPolicyMemo(Base):
    __tablename__ = "hr_policies"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="Company Policy")  # Company Policy | Announcement | Internal Memo
    summary: Mapped[str] = mapped_column(String(400), default="")
    content: Mapped[str] = mapped_column(Text, default="")
    published_by: Mapped[str] = mapped_column(String(120), default="HR & Admin")
    published_date: Mapped[str] = mapped_column(String(30), default="")
    attachment_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    attachment_name: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class OnboardingItem(Base):
    __tablename__ = "onboarding_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class NcfRate(Base):
    __tablename__ = "ncf_rates"

    voyage: Mapped[str] = mapped_column(String(40), primary_key=True)
    ncf_usd: Mapped[float] = mapped_column(Float, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    time_label: Mapped[str] = mapped_column(String(60), default="Just now")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    action_label: Mapped[str] = mapped_column(String(80), default="Open")
    action_type: Mapped[str] = mapped_column(String(40), default="tab")
    action_target: Mapped[str] = mapped_column(String(80), default="dashboard")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    time: Mapped[str] = mapped_column(String(32), nullable=False)
    user: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    details: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
