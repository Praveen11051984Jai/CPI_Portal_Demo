"""Seed script populating Cruise Professionals, Inc database matching CPI Excel workbook, Princess PDFs, and Q&A specs."""
import json
from datetime import date

from app.auth import get_password_hash
from app.database import Base, SessionLocal, engine
from app.models import (
    AuditLog,
    Booking,
    BookingPassenger,
    Employee,
    Lead,
    LeadNote,
    LeaveRequest,
    NcfRate,
    Notification,
    OnboardingItem,
    PaymentRequest,
    PaymentSheet,
    SheetCpiPayment,
    SheetPrincessPayment,
    SystemSettings,
    User,
    VoyageCabin,
)
from app.pricing import build_corrected_values_snapshot, recompute_passenger, recompute_sheet_totals


CEBU_CANCEL_SCHEDULE = json.dumps([
    {"days": "75 Days or More (incl. CFW up to 5d)", "fee": "NONE"},
    {"days": "74 to 60 Days", "fee": "20% of Total Charges"},
    {"days": "59 to 29 Days", "fee": "50% of Total Charges"},
    {"days": "28 to 15 Days", "fee": "75% of Total Charges"},
    {"days": "14 Days or Less", "fee": "100% of Total Charges"},
])

SUN_CANCEL_SCHEDULE = json.dumps([
    {"days": "120 Days or More", "fee": "NONE"},
    {"days": "113 to 119 Days", "fee": "25% of Total Charges"},
    {"days": "91 to 112 Days", "fee": "50% of Total Charges"},
    {"days": "61 to 90 Days", "fee": "75% of Total Charges"},
    {"days": "60 Days or Less", "fee": "100% of Total Charges"},
])

DEFAULT_BANK_ACCOUNTS = json.dumps([
    {"bank": "BPI", "branch": "Salcedo Tordesillas", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "0364-0106-05", "currency": "USD / PHP"},
    {"bank": "BDO", "branch": "La Fuerza Branch", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "1048-8004-9231", "currency": "USD / PHP"},
])


def _split_pax_name(full_name: str):
    """Split 'LAST, FIRST MIDDLE TITLE' into (title, last_name, first_middle_name)."""
    raw = (full_name or "").strip().upper()
    if "," in raw:
        last_part, rest = [x.strip() for x in raw.split(",", 1)]
        tokens = rest.split()
        titles = {"MR", "MS", "MRS", "MISS", "DR", "MASTER"}
        if tokens and tokens[-1] in titles:
            return tokens[-1], last_part, " ".join(tokens[:-1])
        return "", last_part, rest
    return "", raw, ""


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(User).count() > 0:
            print("Database already seeded — skipping.")
            return

        default_pw = get_password_hash("cpi2026!")
        kzt_pw = get_password_hash("CPI2026!")

        u_kzt = User(name="Krizzia Zaldivar Tripathi (KZT)", username="kzt", email="kzt@cruisepro.ph", initials="KZT", hashed_password=kzt_pw, role="Super User / Admin", approver=True, active=True)
        u_nancy = User(name="Nancy (VP)", username="nancy", email="nancy@cruisepro.ph", initials="NV", hashed_password=kzt_pw, role="Approver", approver=True, active=True)
        u_teesh = User(name="Teesh (Finance)", username="teesh", email="teesh@cruisepro.ph", initials="TF", hashed_password=kzt_pw, role="Finance", approver=False, active=True)
        u_agent1 = User(name="Agent 1 (Reservation)", username="agent1", email="agent1@cruisepro.ph", initials="A1", hashed_password=kzt_pw, role="Reservation Team", approver=False, active=True)
        u_agent2 = User(name="Agent 2 (Booking)", username="agent2", email="agent2@cruisepro.ph", initials="A2", hashed_password=kzt_pw, role="Booking Team", approver=False, active=True)
        users = [
            u_kzt,
            u_nancy,
            u_teesh,
            u_agent1,
            u_agent2,
            User(name="Super User", username="superuser", email="superuser@cruisepro.ph", initials="SU", hashed_password=default_pw, role="Super User / Admin", approver=True, active=True),
            User(name="Admin", username="admin", email="admin@cruisepro.ph", initials="AD", hashed_password=default_pw, role="Super User / Admin", approver=True, active=True),
            User(name="Approver", username="approver", email="approver@cruisepro.ph", initials="AP", hashed_password=default_pw, role="Approver", approver=True, active=True),
            User(name="Booking Team", username="booking", email="booking@cruisepro.ph", initials="BK", hashed_password=default_pw, role="Booking Team", approver=False, active=True),
            User(name="Reservation Team", username="reservation", email="reservation@cruisepro.ph", initials="RS", hashed_password=default_pw, role="Reservation Team", approver=False, active=True),
        ]
        db.add_all(users)
        db.flush()

        settings = SystemSettings(
            id=1,
            comm_cruise=25, remit_cruise=75,
            comm_cfw=10, remit_cfw=90,
            comm_air=5, remit_air=95,
            comm_ncf=0, remit_ncf=100,
            remit_special=100, default_agent_comm=15,
            govt_taxes_usd=265, roe=55,
            full_payment_due_days=90, max_due_days=120,
            dashboard_highlight_days=15,
            delete_personal_data_days=90, keep_records_years=10,
            idle_logout_minutes=3,
            map_deposit="DEP (FCD)", map_final="FULL", map_additional="FULL",
            passenger_copy_totals="Gross (cruise rate, no agent comm)",
            dining_text="Use the Princess Cruises App to select dining options",
            promo_conditions="Standard Cancellation Schedule applies.\nA deposit of 30% of the total cruise fare is required. Full payment is required for voyages within 90 days.\nAll promotional discounts are already applied to the fares provided.",
            important_notes="All passports must be valid 6 months after the cruise and match your name in the booking.\nCFW optional cancellation insurance allows cancellation up to 5 days prior to sailing without penalty.",
            fixed_notes="Guarantee cabin - cabin assignment will be given 7-2 days prior to sailing.\nAll payments in USD or PHP equivalent at prevailing ROE.\nBank Details: BPI Salcedo Tordesillas (0364-0106-05) / BDO La Fuerza (1048-8004-9231) — CRUISE PROFESSIONALS, INC.",
        )
        db.add(settings)

        sheets = [
            PaymentSheet(
                id="DW5TMW", name="DW5TMW", subtitle="E627 · Direct Booking",
                handling_agent_phone="0917-111-2233", twid="AB9", prepared_by="MAE",
                voyage="E627", sailing_date="25 Aug 2026", sailing_dt=date(2026, 8, 25),
                ship="Emerald Princess", bookings_count=1, pax=3,
                total_due=2369.63, paid=0.00, balance=2369.63,
                roe=55.0, govt_tax_roundoff=0.0,
                full_payment_due="27 May 2026", due_note="193 days overdue",
                is_overdue=True, days_until_due=-193, status="Full payment due soon",
                cancellation_schedule_json=CEBU_CANCEL_SCHEDULE,
                bank_accounts_json=DEFAULT_BANK_ACCOUNTS,
                owner_agent="agent1", created_by_user_id=u_agent1.id,
            ),
            PaymentSheet(
                id="CEBUFORTUNE", name="CEBUFORTUNE - MS. LESLEY",
                subtitle="Y722 · 7N NORWEGIAN FJORDS RT SOU",
                handling_agent_phone="0917-888-7766", twid="AB9", prepared_by="MAE",
                voyage="Y722", sailing_date="10 Jul 2027", sailing_dt=date(2027, 7, 10),
                ship="Sky Princess", bookings_count=5, pax=14,
                total_due=20868.60, paid=10200.00, balance=10668.60,
                roe=55.0, govt_tax_roundoff=132.0,
                full_payment_due="08 Apr 2027", due_note="in 123 days",
                is_overdue=False, days_until_due=123, status="Open",
                cancellation_schedule_json=CEBU_CANCEL_SCHEDULE,
                bank_accounts_json=DEFAULT_BANK_ACCOUNTS,
                owner_agent="agent1", created_by_user_id=u_agent1.id,
            ),
            PaymentSheet(
                id="CPI-TERESITA", name="CPI - MS. TERESITA CANLAS",
                subtitle="U740A · 14N MEDITERRANEAN WITH GREECE, TURKEY, & ADRIATIC ROM-BCN",
                handling_agent_phone="0917-504-0328", twid="AB9", prepared_by="MAE",
                voyage="U740A", sailing_date="24 Oct 2027", sailing_dt=date(2027, 10, 24),
                ship="Sun Princess", bookings_count=2, pax=4,
                total_due=9885.20, paid=400.00, balance=9485.20,
                roe=55.0, govt_tax_roundoff=265.0,
                full_payment_due="25 Jun 2027", due_note="in 201 days",
                is_overdue=False, days_until_due=201, status="Open",
                cancellation_schedule_json=SUN_CANCEL_SCHEDULE,
                bank_accounts_json=DEFAULT_BANK_ACCOUNTS,
                owner_agent="agent2", created_by_user_id=u_agent2.id,
            ),
        ]
        db.add_all(sheets)
        db.flush()

        bookings = [
            Booking(code="DW5TMW", source="Direct", sheet_id="DW5TMW", sheet_name="DW5TMW", voyage="E627", sailing="25 Aug 2026", sailing_dt=date(2026, 8, 25), ship="Emerald Princess", cabin="BALCONY BA / A405", passengers="GO, KYLE PATRICK MR; GO, CAMILLE MS; GO, KEANE RYAN MR", pax=3, agent_comm_pct=0.0, total_due=2369.63, paid=0.00, balance=2369.63, due_date="27 May 2026", due_note="193 days overdue", is_overdue=True, status="Full payment due soon", visa_ready=0, visa_total=3, cancelled=False, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="ML5N5G", source="Agent", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", voyage="Y722", sailing="10 Jul 2027", sailing_dt=date(2027, 7, 10), ship="Sky Princess", cabin="MINI SUITE MB / A524", passengers="LIM, CHARLIE MR; LIM, MARJORIE MS; LIM, MARY MARGARET ANNE MS", pax=3, agent_comm_pct=15.0, total_due=5669.80, paid=2500.00, balance=3169.80, due_date="08 Apr 2027", due_note="in 123 days", is_overdue=False, status="Approved", visa_ready=1, visa_total=3, cancelled=False, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="ML5N6J", source="Agent", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", issue_date="November 26, 2026", voyage="Y722", sailing="10 Jul 2027", sailing_dt=date(2027, 7, 10), embarkation="July 10, 2027 / Southampton (For London)", disembarkation="July 17, 2027 / Southampton (For London)", ship="Sky Princess", cabin="A333 / MB (CPI: A733)", beds="Convertible Twins", deck_group="Middle", ship_zone="Mid-Forward", passengers="GO, MELODY ANN MS; GO, JASON MR; GO, MIKA ANDREA MS; GO, JENSON KODI MR", pax=4, agent_comm_pct=15.0, total_due=6151.00, paid=2500.00, balance=3651.00, due_date="08 Apr 2027", due_note="in 123 days", is_overdue=False, status="Deposit paid", visa_ready=2, visa_total=4, cancelled=False, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="ML5N6P", source="Agent", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", voyage="Y722", sailing="10 Jul 2027", sailing_dt=date(2027, 7, 10), ship="Sky Princess", cabin="DELUXE BALCONY DB / D514", passengers="SATO, JAYCEL MS; SATO, YUNIHIKO MR", pax=2, agent_comm_pct=15.0, total_due=4523.90, paid=1600.00, balance=2923.90, due_date="08 Apr 2027", due_note="in 123 days", is_overdue=False, status="Deposit paid", visa_ready=2, visa_total=2, cancelled=False, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="ML5N6X", source="Agent", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", voyage="Y722", sailing="10 Jul 2027", sailing_dt=date(2027, 7, 10), ship="Sky Princess", cabin="DELUXE BALCONY DB / D516", passengers="SATO, YOKO MS; SATO, KENICHIRO MR", pax=2, agent_comm_pct=15.0, total_due=4523.90, paid=1600.00, balance=2923.90, due_date="08 Apr 2027", due_note="in 123 days", is_overdue=False, status="Deposit paid", visa_ready=0, visa_total=2, cancelled=False, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="MQ6XVV", source="Agent", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", voyage="Y722", sailing="10 Jul 2027", sailing_dt=date(2027, 7, 10), ship="Sky Princess", cabin="DELUXE BALCONY DB / D512", passengers="SIERRA OLANO, VICTORIA MARIE MISS; SIERRA, OLANO, ALEXANDRA VICTORIA MS", pax=3, agent_comm_pct=15.0, total_due=0.00, paid=0.00, balance=0.00, due_date="08 Apr 2027", due_note="Cancelled (USD 2,000 refunded 15 Oct 2026)", is_overdue=False, status="Cancelled", visa_ready=0, visa_total=3, cancelled=True, cancellations_json=CEBU_CANCEL_SCHEDULE, owner_agent="agent1", created_by_user_id=u_agent1.id),
            Booking(code="MD4TMG", source="Agent", sheet_id="CPI-TERESITA", sheet_name="CPI - MS. TERESITA CANLAS", voyage="U740A", sailing="24 Oct 2027", sailing_dt=date(2027, 10, 24), ship="Sun Princess", cabin="INSIDE IA / 14406", passengers="CANLAS, TERESITA MS; CANLAS, RIZAL MR", pax=2, agent_comm_pct=15.0, promo_code="NLW, 2GH, NSW", total_due=4942.60, paid=200.00, balance=4742.60, due_date="25 Jun 2027", due_note="in 201 days", is_overdue=False, status="Deposit paid", visa_ready=0, visa_total=2, cancelled=False, cancellations_json=SUN_CANCEL_SCHEDULE, owner_agent="agent2", created_by_user_id=u_agent2.id),
            Booking(code="MD4TGR", source="Agent", sheet_id="CPI-TERESITA", sheet_name="CPI - MS. TERESITA CANLAS", voyage="U740A", sailing="24 Oct 2027", sailing_dt=date(2027, 10, 24), ship="Sun Princess", cabin="INSIDE IA / 14402", passengers="DEARDEAN, GEOFFREY MR; DEARDEAN, ROSEMARIE MS", pax=2, agent_comm_pct=15.0, promo_code="NLW, 2GH, NSW", total_due=4942.60, paid=200.00, balance=4742.60, due_date="25 Jun 2027", due_note="in 201 days", is_overdue=False, status="Approved", visa_ready=0, visa_total=2, cancelled=False, cancellations_json=SUN_CANCEL_SCHEDULE, owner_agent="agent2", created_by_user_id=u_agent2.id),
        ]
        db.add_all(bookings)
        db.flush()

        # Per-passenger Excel rows!
        sheet_map = {s.id: s for s in sheets}
        bkg_map = {b.code: b for b in bookings}

        def add_pax(code, sheet_id, order, name, rate, ncf, tax, dep, full=0.0, comm_pct=15.0, obc=0.0, bkg_dt="27-Oct-26", visa=False):
            p_title, p_last, p_first = _split_pax_name(name)
            p = BookingPassenger(
                booking_code=code, sheet_id=sheet_id, sort_order=order,
                full_name=name, title=p_title, last_name=p_last, first_middle_name=p_first,
                orig_full_name=name, age_group="Adult", stateroom_type=bkg_map[code].cabin,
                bkg_date=bkg_dt, visa_ready=visa,
                cruise_rate=rate, base_fare=rate, agent_comm_pct=comm_pct,
                port_expenses=ncf, govt_taxes=tax, dep_fcd=dep, full_paid=full,
                onboard_credit=obc, orig_cruise_rate=rate, orig_port_expenses=ncf, orig_govt_taxes=tax,
            )
            recompute_passenger(p, settings, sheet_map[sheet_id], bkg_map[code])
            db.add(p)

        # Sun Princess U740A exact Excel AGENT sheet rows! (Total Due: 9,885.20, Paid: 400, Balance: 9,485.20, GSA Rev: 847.20)
        add_pax("MD4TMG", "CPI-TERESITA", 1, "CANLAS, TERESITA MS", 2118.00, 406.00, 265.00, -100.00, comm_pct=15.0)
        add_pax("MD4TMG", "CPI-TERESITA", 2, "CANLAS, RIZAL MR", 2118.00, 406.00, 265.00, -100.00, comm_pct=15.0)
        add_pax("MD4TGR", "CPI-TERESITA", 1, "DEARDEAN, GEOFFREY MR", 2118.00, 406.00, 265.00, -100.00, comm_pct=15.0)
        add_pax("MD4TGR", "CPI-TERESITA", 2, "DEARDEAN, ROSEMARIE MS", 2118.00, 406.00, 265.00, -100.00, comm_pct=15.0)

        # Sky Princess ML5N6J exact Concept Doc Sec 6 figures (2,658.00 cruise rate, 203.00 NCF, 132.00 taxes+fees = 2,594.30 per 1st/2nd pax)
        add_pax("ML5N6J", "CEBUFORTUNE", 1, "GO, MELODY ANN MS", 2658.00, 203.00, 132.00, -1000.00, obc=100.0, bkg_dt="26-Nov-26", visa=True)
        add_pax("ML5N6J", "CEBUFORTUNE", 2, "GO, JASON MR", 2658.00, 203.00, 132.00, -1000.00, obc=100.0, bkg_dt="26-Nov-26", visa=True)
        add_pax("ML5N6J", "CEBUFORTUNE", 3, "GO, MIKA ANDREA MS", 172.00, 203.00, 132.00, -250.00, bkg_dt="26-Nov-26")
        add_pax("ML5N6J", "CEBUFORTUNE", 4, "GO, JENSON KODI MR", 172.00, 203.00, 132.00, -250.00, bkg_dt="26-Nov-26")

        # ML5N5G
        add_pax("ML5N5G", "CEBUFORTUNE", 1, "LIM, CHARLIE MR", 2658.00, 203.00, 132.00, -1000.00, visa=True)
        add_pax("ML5N5G", "CEBUFORTUNE", 2, "LIM, MARJORIE MS", 2658.00, 203.00, 132.00, -1000.00)
        add_pax("ML5N5G", "CEBUFORTUNE", 3, "LIM, MARY MARGARET ANNE MS", 172.00, 203.00, 132.00, -500.00)

        # ML5N6P & ML5N6X
        add_pax("ML5N6P", "CEBUFORTUNE", 1, "SATO, JAYCEL MS", 2267.00, 203.00, 132.00, -800.00, visa=True)
        add_pax("ML5N6P", "CEBUFORTUNE", 2, "SATO, YUNIHIKO MR", 2267.00, 203.00, 132.00, -800.00, visa=True)
        add_pax("ML5N6X", "CEBUFORTUNE", 1, "SATO, YOKO MS", 2267.00, 203.00, 132.00, -800.00)
        add_pax("ML5N6X", "CEBUFORTUNE", 2, "SATO, KENICHIRO MR", 2267.00, 203.00, 132.00, -800.00)

        # MQ6XVV (Cancelled with retained deposit + refund = 0 net)
        add_pax("MQ6XVV", "CEBUFORTUNE", 1, "SIERRA OLANO, VICTORIA MARIE MISS", 0.0, 0.0, 0.0, -1000.00, full=1000.00)
        add_pax("MQ6XVV", "CEBUFORTUNE", 2, "SIERRA OLANO, ALEXANDRA VICTORIA MS", 0.0, 0.0, 0.0, -1000.00, full=1000.00)

        # DW5TMW (Direct Booking)
        add_pax("DW5TMW", "DW5TMW", 1, "GO, KYLE PATRICK MR", 789.88, 0.0, 0.0, 0.0, comm_pct=0.0)
        add_pax("DW5TMW", "DW5TMW", 2, "GO, CAMILLE MS", 789.88, 0.0, 0.0, 0.0, comm_pct=0.0)
        add_pax("DW5TMW", "DW5TMW", 3, "GO, KEANE RYAN MR", 789.87, 0.0, 0.0, 0.0, comm_pct=0.0)

        db.flush()
        for sid in sheet_map:
            recompute_sheet_totals(db, sid)
        for b in bookings:
            pax_list = db.query(BookingPassenger).filter(BookingPassenger.booking_code == b.code).all()
            b.original_extracted_json = json.dumps({
                "booking_code": b.code,
                "passengers": [
                    {
                        "full_name": p.full_name,
                        "base_fare": p.orig_cruise_rate,
                        "govt_taxes": p.orig_govt_taxes,
                        "req_cruise_fees": p.raw_req_cruise_fees,
                        "princess_total_fare": round(p.orig_cruise_rate + p.orig_govt_taxes, 2),
                        "onboard_credit": p.onboard_credit,
                    }
                    for p in pax_list
                ],
            })
            b.corrected_values_json = build_corrected_values_snapshot(b, pax_list)

        # Payment to Princess Ledger (rows 72-75 of Excel)
        db.add_all([
            SheetPrincessPayment(sheet_id="CPI-TERESITA", pay_date="27-Oct-26", booking_code="MD4TMG", amount=100.0, notes="FCD - 1ST PAX"),
            SheetPrincessPayment(sheet_id="CPI-TERESITA", pay_date="27-Oct-26", booking_code="MD4TMG", amount=100.0, notes="FCD - 2ND PAX"),
            SheetPrincessPayment(sheet_id="CPI-TERESITA", pay_date="27-Oct-26", booking_code="MD4TGR", amount=100.0, notes="FCD - 1ST PAX"),
            SheetPrincessPayment(sheet_id="CPI-TERESITA", pay_date="27-Oct-26", booking_code="MD4TGR", amount=100.0, notes="FCD - 2ND PAX"),
            SheetPrincessPayment(sheet_id="CEBUFORTUNE", pay_date="26-Nov-26", booking_code="ML5N6J", cc=2500.0, amount=2500.0, notes="Deposit via Princess Polar"),
            SheetPrincessPayment(sheet_id="CEBUFORTUNE", pay_date="26-Nov-26", booking_code="ML5N5G", cc=2500.0, amount=2500.0, notes="Deposit via Princess Polar"),
        ])

        # Payment History to CPI Ledger (matches Excel H59..H64 reconciliation)
        db.add_all([
            SheetCpiPayment(sheet_id="CPI-TERESITA", or_number="OR-2026-103", description="ONBOARD DEPOSIT VIA FCD (MD4TMG)", pay_date="27-Oct-26", amount_usd=200.00, entry_type="Manual"),
            SheetCpiPayment(sheet_id="CEBUFORTUNE", or_number="OR-2026-091", description="DEPOSIT RECEIPTS - ML5N5G / ML5N6J / ML5N6P / ML5N6X", pay_date="26-Nov-26", amount_usd=8200.00, entry_type="Manual"),
            SheetCpiPayment(sheet_id="CEBUFORTUNE", or_number="OR-2026-092", description="MQ6XVV RETAINED DEPOSIT / REFUND NET", pay_date="15-Oct-26", amount_usd=2000.00, entry_type="Adjustment"),
        ])

        payment_requests = [
            PaymentRequest(id="PR-2026-001", booking_code="DW5TMW", sheet_id="DW5TMW", sheet_name="DW5TMW", type="Final", mode="Credit Card", column="FULL", amount_scope="Per Booking", is_refund=False, amount_usd=2369.63, date="2026-12-06", submitted_by="Agent 1 (Reservation)", status="Pending", notes="Full overdue balance settlement proof attached.", reject_reason="", owner_agent="agent1", created_by_user_id=u_agent1.id),
            PaymentRequest(id="PR-2026-002", booking_code="ML5N5G", sheet_id="CEBUFORTUNE", sheet_name="CEBUFORTUNE - MS. LESLEY", type="Additional", mode="Credit Card", column="FULL", amount_scope="Per Booking", is_refund=False, amount_usd=1000.00, date="2026-12-05", submitted_by="Agent 1 (Reservation)", status="Approved · To Post", notes="Partial settlement towards Sky Princess mini suite.", reject_reason="", approved_by="Nancy (VP)", owner_agent="agent1", created_by_user_id=u_agent1.id),
            PaymentRequest(id="PR-2026-003", booking_code="MD4TGR", sheet_id="CPI-TERESITA", sheet_name="CPI - MS. TERESITA CANLAS", type="Deposit", mode="FCD", column="DEP (FCD)", amount_scope="Per Booking", is_refund=False, amount_usd=200.00, date="2026-12-02", submitted_by="Agent 2 (Booking)", status="Completed", notes="ONBOARD DEPOSIT VIA FCD (MD4TGR)", reject_reason="", approved_by="Nancy (VP)", posted_by="Teesh (Finance)", or_number="OR-2026-104", payment_date="2026-12-02", owner_agent="agent2", created_by_user_id=u_agent2.id),
            PaymentRequest(id="PR-2026-004", booking_code="MD4TMG", sheet_id="CPI-TERESITA", sheet_name="CPI - MS. TERESITA CANLAS", type="Additional", mode="Bank Transfer", column="FULL", amount_scope="Per Booking", is_refund=False, amount_usd=1200.00, date="2026-12-06", submitted_by="Agent 2 (Booking)", status="Pending", notes="Sun Princess partial installment for Canlas cabin.", reject_reason="", owner_agent="agent2", created_by_user_id=u_agent2.id),
        ]
        db.add_all(payment_requests)

        # Voyage Availability & Cabin Search Inventory
        cabins = [
            VoyageCabin(voyage="Y722", ship="Sky Princess", destination="7 Days Europe - North Cape (RT Southampton)", sailing_date="10 Jul 2027", embarkation="Southampton (London)", disembarkation="Southampton (London)", cabin_number="A335", category="MINI SUITE MB", deck="Aloha (Middle)", zone="Mid-Forward", max_berths=4, base_fare_usd=2658.0, ncf_usd=203.0, taxes_usd=132.0, status="Available", notes="Convertible Twins + Sofa Bed"),
            VoyageCabin(voyage="Y722", ship="Sky Princess", destination="7 Days Europe - North Cape (RT Southampton)", sailing_date="10 Jul 2027", embarkation="Southampton (London)", disembarkation="Southampton (London)", cabin_number="D518", category="DELUXE BALCONY DB", deck="Dolphin (Middle)", zone="Mid-Ship", max_berths=2, base_fare_usd=2267.0, ncf_usd=203.0, taxes_usd=132.0, status="Available", notes="Mid-ship balcony"),
            VoyageCabin(voyage="Y722", ship="Sky Princess", destination="7 Days Europe - North Cape (RT Southampton)", sailing_date="10 Jul 2027", embarkation="Southampton (London)", disembarkation="Southampton (London)", cabin_number="B412", category="BALCONY BA", deck="Baja", zone="Mid-Ship", max_berths=3, base_fare_usd=1980.0, ncf_usd=203.0, taxes_usd=132.0, status="Hold", notes="Held for Cebu Horizon quote"),
            VoyageCabin(voyage="U740A", ship="Sun Princess", destination="14N Mediterranean w/ Greece, Turkey & Adriatic (ROM-BCN)", sailing_date="24 Oct 2027", embarkation="Civitavecchia (Rome)", disembarkation="Barcelona", cabin_number="14410", category="INSIDE IA", deck="Deck 14", zone="Forward", max_berths=2, base_fare_usd=2118.0, ncf_usd=406.0, taxes_usd=265.0, status="Available", notes="Near Canlas group cabins"),
            VoyageCabin(voyage="U740A", ship="Sun Princess", destination="14N Mediterranean w/ Greece, Turkey & Adriatic (ROM-BCN)", sailing_date="24 Oct 2027", embarkation="Civitavecchia (Rome)", disembarkation="Barcelona", cabin_number="12214", category="DELUXE BALCONY DB", deck="Deck 12", zone="Mid-Ship", max_berths=4, base_fare_usd=2890.0, ncf_usd=406.0, taxes_usd=265.0, status="Available", notes="Connecting cabin available"),
            VoyageCabin(voyage="E627", ship="Emerald Princess", destination="12N British Isles (RT Southampton)", sailing_date="25 Aug 2026", embarkation="Southampton", disembarkation="Southampton", cabin_number="A409", category="BALCONY BA", deck="Aloha", zone="Mid-Ship", max_berths=3, base_fare_usd=1690.0, ncf_usd=245.0, taxes_usd=185.0, status="Available", notes="Last remaining BA stateroom"),
        ]
        db.add_all(cabins)

        leads_data = [
            ("LD-101", "Dr. Roberto & Clara Villanueva", "r.villanueva@medph.com", "+63 917 882 4410", "Website", "U740A · Sun Princess (14N Med)", "CPI-TERESITA", 4, 11200, "2026-12-07", "Hot", "Negotiating", "Booking 1", "2026-12-05", "Requested 2 connecting Deluxe Balcony cabins. Reviewing Princess Plus package."),
            ("LD-102", "Cebu Horizon Travel Group", "groups@cebuhorizon.ph", "+63 918 554 9021", "Travel Agent", "Y722 · Sky Princess (7N Fjords)", "CEBUFORTUNE", 10, 24500, "2026-12-08", "Hot", "Quote Sent", "Booking 2", "2026-12-04", "Sent formal group quote for 5 cabins with 15% agent commission."),
            ("LD-103", "Atty. Miguel Soriano", "msoriano@sorianolaw.ph", "+63 917 301 7762", "Referral", "E627 · Emerald Princess", "DW5TMW", 2, 4800, "2026-12-09", "Warm", "Contacted", "Booking 1", "2026-12-03", "Spoke via phone; prefers Mini Suite on Aloha deck."),
            ("LD-104", "Patricia & Enzo Bautista", "pat.bautista@gmail.com", "+63 927 612 3309", "Facebook Ads", "Y722 · Sky Princess (7N Fjords)", "CEBUFORTUNE", 2, 5200, "2026-12-07", "Warm", "New Inquiry", "Booking 3", "2026-12-06", "Inquired about honeymoon promo and Schengen visa assistance."),
            ("LD-105", "Lourdes Tan-Chua Family", "lourdes.tc@yahoo.com", "+63 917 990 1124", "Walk-in", "U740A · Sun Princess (14N Med)", "CPI-TERESITA", 6, 16800, "2026-12-10", "Cold", "New Inquiry", "Booking 4", "2026-12-02", "Visited Makati office, collecting brochures for 2027 family reunion."),
            ("LD-106", "Kenneth & Joyce Ong", "kenneth.ong@ongcorp.ph", "+63 917 445 8120", "Referral", "U740A · Sun Princess", "CPI-TERESITA", 2, 5400, "2026-12-01", "Hot", "Converted", "Booking 2", "2026-12-01", "Confirmed deposit and converted to active booking."),
        ]
        for lid, name, email, phone, src, voyage, sid, pax, val, nfu, temp, stg, rep, ndate, ntxt in leads_data:
            lead_owner = "agent1" if sid in ("DW5TMW", "CEBUFORTUNE") else "agent2"
            lead_uid = u_agent1.id if lead_owner == "agent1" else u_agent2.id
            db.add(Lead(id=lid, name=name, email=email, phone=phone, source=src, voyage=voyage, sheet_id=sid, pax=pax, est_value_usd=val, next_follow_up=nfu, temp=temp, stage=stg, assigned_rep=rep, owner_agent=lead_owner, created_by_user_id=lead_uid))
            db.add(LeadNote(lead_id=lid, date=ndate, text=ntxt, author=rep))

        employees = [
            Employee(id="EMP-01", name="Krizzia Zaldivar Tripathi", role="Managing Director / Admin", dept="Executive", email="kzt@cruisepro.ph", phone="+63 917 100 0001", join_date="2019-03-15", base_salary_php=145000, comm_php=28500, deductions_php=12400, status="Active", attendance="Present", check_in="08:45 AM", payroll_status="Pending"),
            Employee(id="EMP-02", name="Nancy (VP)", role="VP Operations & Approver", dept="Executive", email="nancy@cruisepro.ph", phone="+63 917 100 0002", join_date="2018-06-01", base_salary_php=130000, comm_php=19000, deductions_php=11200, status="Active", attendance="Present", check_in="08:52 AM", payroll_status="Pending"),
            Employee(id="EMP-03", name="Teesh (Finance)", role="Finance & Settlement Lead", dept="Finance", email="teesh@cruisepro.ph", phone="+63 917 100 0003", join_date="2020-09-10", base_salary_php=78000, comm_php=5000, deductions_php=6800, status="Active", attendance="Present", check_in="08:58 AM", payroll_status="Pending"),
            Employee(id="EMP-04", name="Booking 1 (Marco Reyes)", role="Senior Cruise Specialist", dept="Booking & Sales", email="book1@cruisepro.ph", phone="+63 917 100 0004", join_date="2021-04-12", base_salary_php=48000, comm_php=24200, deductions_php=4100, status="Active", attendance="Present", check_in="09:02 AM", payroll_status="Pending"),
            Employee(id="EMP-05", name="Booking 2 (Clarisse Sy)", role="Cruise Sales Consultant", dept="Booking & Sales", email="book2@cruisepro.ph", phone="+63 917 100 0005", join_date="2022-01-18", base_salary_php=44000, comm_php=18600, deductions_php=3800, status="Active", attendance="Remote", check_in="08:55 AM", payroll_status="Pending"),
            Employee(id="EMP-06", name="Booking 3 (Paolo Dizon)", role="Cruise Sales Consultant", dept="Booking & Sales", email="book3@cruisepro.ph", phone="+63 917 100 0006", join_date="2023-07-03", base_salary_php=40000, comm_php=11500, deductions_php=3200, status="On Leave", attendance="On Leave", check_in="—", payroll_status="Pending"),
            Employee(id="EMP-07", name="Reservation 1 (Bea Cruz)", role="Reservations Coordinator", dept="Reservations", email="res1@cruisepro.ph", phone="+63 917 100 0007", join_date="2021-11-22", base_salary_php=42000, comm_php=8400, deductions_php=3500, status="Active", attendance="Present", check_in="08:49 AM", payroll_status="Pending"),
            Employee(id="EMP-08", name="Elena Mendoza", role="HR & Admin Manager", dept="HR & Admin", email="hr@cruisepro.ph", phone="+63 917 100 0008", join_date="2020-02-14", base_salary_php=68000, comm_php=0, deductions_php=5600, status="Active", attendance="Present", check_in="08:40 AM", payroll_status="Pending"),
        ]
        db.add_all(employees)
        db.flush()

        db.add_all([
            LeaveRequest(id="LV-2026-01", emp_id="EMP-06", emp_name="Booking 3 (Paolo Dizon)", type="Annual", dates="Dec 05 – Dec 08, 2026", days=3, reason="Family out-of-town trip", status="Approved", decided_by="Elena Mendoza"),
            LeaveRequest(id="LV-2026-02", emp_id="EMP-05", emp_name="Booking 2 (Clarisse Sy)", type="Sick", dates="Dec 09 – Dec 10, 2026", days=2, reason="Medical check-up & recovery", status="Pending"),
            LeaveRequest(id="LV-2026-03", emp_id="EMP-07", emp_name="Reservation 1 (Bea Cruz)", type="Emergency", dates="Dec 11, 2026", days=1, reason="Urgent family errand", status="Pending"),
        ])

        db.add_all([
            OnboardingItem(title="Sign Employment Contract & NDA", done=True, sort_order=1),
            OnboardingItem(title="Princess Cruises Polar Online Portal Credentials", done=True, sort_order=2),
            OnboardingItem(title="Data Privacy & 90-Day Passenger Retention Training", done=False, sort_order=3),
            OnboardingItem(title="CPI Payment Sheet & ROE Calculation Walkthrough", done=False, sort_order=4),
            OnboardingItem(title="Enroll in HMO & Payroll Bank Account Setup", done=True, sort_order=5),
        ])

        db.add_all([
            NcfRate(voyage="U740A", ncf_usd=406.00),
            NcfRate(voyage="Y722", ncf_usd=203.00),
            NcfRate(voyage="E627", ncf_usd=245.00),
        ])

        db.add_all([
            Notification(id="N-1", category="Payments", title="DW5TMW is 193 days overdue ($2,369.63)", message="Emerald Princess (E627) full payment was due 27 May 2026.", time_label="10 mins ago", read=False, action_label="Inspect Sheet", action_type="sheet", action_target="DW5TMW"),
            Notification(id="N-2", category="Payments", title="Payment Request PR-2026-001 awaiting approval", message="Booking 1 submitted $2,369.63 (Final · Credit Card) for DW5TMW.", time_label="35 mins ago", read=False, action_label="Review Approval", action_type="tab", action_target="approvals"),
            Notification(id="N-3", category="Leads", title="Hot Lead: Dr. Roberto & Clara Villanueva ($11,200)", message="Negotiating 2 connecting balconies on Sun Princess (U740A).", time_label="1 hour ago", read=False, action_label="Open Lead", action_type="lead", action_target="LD-101"),
            Notification(id="N-4", category="HR", title="2 Leave Requests pending HR approval", message="Clarisse Sy (Sick, 2d) and Bea Cruz (Emergency, 1d) awaiting decision.", time_label="2 hours ago", read=False, action_label="Review Leave", action_type="hr", action_target="attendance"),
        ])

        db.add_all([
            AuditLog(time="2026-12-06 15:15", user="Krizzia Zaldivar Tripathi (KZT)", category="Auth", action="Login", details="Authenticated session started"),
            AuditLog(time="2026-12-06 14:42", user="Booking 1", category="Payment", action="Request Submitted", details="Created PR-2026-001 ($2,369.63) for DW5TMW"),
            AuditLog(time="2026-12-06 11:20", user="Booking 3", category="CRM", action="New Lead Added", details="Captured Patricia & Enzo Bautista ($5,200) via Facebook Ads"),
            AuditLog(time="2026-12-05 17:10", user="Elena Mendoza", category="HR", action="Leave Approved", details="Approved 3-day Annual Leave for Booking 3 (Paolo Dizon)"),
        ])

        db.commit()
        from app.routers.employee_hub import ensure_employee_hub_seeded

        ensure_employee_hub_seeded(db)
        print("Seeded Cruise Professionals, Inc database successfully.")
    finally:
        db.close()


def ensure_demo_users() -> None:
    """Ensure kzt, nancy, teesh, agent1, and agent2 accounts exist even on pre-existing DBs."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        demo_pw = get_password_hash("CPI2026!")
        required = [
            ("kzt", "Krizzia Zaldivar Tripathi (KZT)", "kzt@cruisepro.ph", "KZT", "Super User / Admin", True),
            ("nancy", "Nancy (VP)", "nancy@cruisepro.ph", "NV", "Approver", True),
            ("teesh", "Teesh (Finance)", "teesh@cruisepro.ph", "TF", "Finance", False),
            ("agent1", "Agent 1 (Reservation)", "agent1@cruisepro.ph", "A1", "Reservation Team", False),
            ("agent2", "Agent 2 (Booking)", "agent2@cruisepro.ph", "A2", "Booking Team", False),
        ]
        changed = False
        for uname, name, email, initials, role, approver in required:
            if not db.query(User).filter(User.username == uname).first():
                db.add(User(
                    name=name,
                    username=uname,
                    email=email,
                    initials=initials,
                    hashed_password=demo_pw,
                    role=role,
                    approver=approver,
                    active=True,
                ))
                changed = True
        if changed:
            db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    seed()
