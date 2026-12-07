"""Exact CPI Excel workbook pricing & commission calculation engine."""
from sqlalchemy.orm import Session

from app.models import Booking, BookingPassenger, PaymentSheet, SystemSettings


def recompute_passenger(
    pax: BookingPassenger,
    settings: SystemSettings,
    sheet: PaymentSheet,
    booking: Booking,
) -> BookingPassenger:
    """Reproduce Excel AGENT sheet row formulas (H..Z)."""
    if booking.cancelled:
        pax.cruise_rate = 0.0
        pax.promo_discount = 0.0
        pax.fcc_goodwill = 0.0
        pax.new_fare = 0.0
        pax.less_agt = 0.0
        pax.net_cruise = 0.0
        pax.cfw = 0.0
        pax.trfs = 0.0
        pax.pckgs = 0.0
        pax.flight_choice = 0.0
        pax.air_fees = 0.0
        pax.port_expenses = 0.0
        pax.govt_taxes = 0.0
        pax.total_due = 0.0
        pax.balance_due = round(pax.dep_fcd + pax.full_paid, 2)
        pax.comm_fare = 0.0
        pax.ttl_rmt_to_pcla = 0.0
        pax.gsa_rev = 0.0
        return pax

    pax.cruise_rate = float(pax.cruise_rate or 0.0)
    pax.fcc_goodwill = float(pax.fcc_goodwill or 0.0)
    pax.cfw = float(pax.cfw or 0.0)
    pax.trfs = float(pax.trfs or 0.0)
    pax.pckgs = float(pax.pckgs or 0.0)
    pax.flight_choice = float(pax.flight_choice or 0.0)
    pax.air_fees = float(pax.air_fees or 0.0)
    pax.port_expenses = float(pax.port_expenses or 0.0)
    pax.govt_taxes = float(pax.govt_taxes or 0.0)
    pax.dep_fcd = float(pax.dep_fcd or 0.0)
    pax.full_paid = float(pax.full_paid or 0.0)

    promo_type = (getattr(booking, "promo_discount_type", "amount") or "amount").lower()
    promo_val = float(getattr(booking, "promo_discount_value", 0.0) or 0.0)
    if promo_val > 0:
        if promo_type == "percent":
            pax.promo_discount = round(pax.cruise_rate * (promo_val / 100.0), 2)
        else:
            pax.promo_discount = round(promo_val, 2)
    else:
        pax.promo_discount = 0.0

    effective_cruise = max(0.0, round(pax.cruise_rate - pax.promo_discount, 2))
    pax.new_fare = round(effective_cruise + pax.fcc_goodwill, 2)
    pct = float(pax.agent_comm_pct if pax.agent_comm_pct is not None else booking.agent_comm_pct)
    pax.less_agt = round(-pax.new_fare * (pct / 100.0), 2)
    pax.net_cruise = round(pax.new_fare + pax.less_agt, 2)

    pax.total_due = round(
        pax.net_cruise
        + pax.cfw
        + pax.trfs
        + pax.pckgs
        + pax.flight_choice
        + pax.air_fees
        + pax.port_expenses
        + pax.govt_taxes,
        2,
    )
    pax.balance_due = round(pax.total_due + pax.dep_fcd + pax.full_paid, 2)
    pax.comm_fare = pax.new_fare

    remit_cruise = (100.0 - settings.comm_cruise) / 100.0
    remit_cfw = (100.0 - settings.comm_cfw) / 100.0
    remit_air = (100.0 - settings.comm_air) / 100.0
    remit_ncf = (booking.ncf_remit_pct if booking.ncf_remit_pct is not None else settings.remit_ncf) / 100.0

    tax_roundoff = (
        sheet.govt_tax_roundoff
        if sheet.govt_tax_roundoff and sheet.govt_tax_roundoff > 0
        else pax.govt_taxes
    )

    pax.ttl_rmt_to_pcla = round(
        (pax.comm_fare * remit_cruise)
        + (pax.cfw * remit_cfw)
        + (pax.pckgs * remit_air)
        + (pax.port_expenses * remit_ncf)
        + pax.trfs
        + pax.flight_choice
        + pax.air_fees
        + tax_roundoff,
        2,
    )
    pax.gsa_rev = round(pax.total_due - pax.ttl_rmt_to_pcla, 2)
    return pax


def recompute_sheet_totals(db: Session, sheet_id: str) -> PaymentSheet | None:
    """Recompute all passenger rows, bookings, and sheet-level totals (summing ALL rows)."""
    sheet = db.query(PaymentSheet).filter(PaymentSheet.id == sheet_id).first()
    if not sheet:
        return None
    settings = db.query(SystemSettings).first() or SystemSettings(id=1)

    bookings = db.query(Booking).filter(Booking.sheet_id == sheet_id).all()
    sheet_total_due = 0.0
    sheet_paid = 0.0
    sheet_balance = 0.0
    sheet_comm_fare = 0.0
    sheet_ttl_rmt = 0.0
    sheet_gsa_rev = 0.0
    sheet_pax_count = 0

    for booking in bookings:
        rows = (
            db.query(BookingPassenger)
            .filter(BookingPassenger.booking_code == booking.code)
            .order_by(BookingPassenger.sort_order, BookingPassenger.id)
            .all()
        )
        if rows:
            b_total = 0.0
            b_paid = 0.0
            b_bal = 0.0
            names = []
            visa_ready_cnt = 0
            for r in rows:
                recompute_passenger(r, settings, sheet, booking)
                b_total += r.total_due
                b_paid += abs(r.dep_fcd + r.full_paid)
                b_bal += r.balance_due
                sheet_comm_fare += r.comm_fare
                sheet_ttl_rmt += r.ttl_rmt_to_pcla
                sheet_gsa_rev += r.gsa_rev
                names.append(r.full_name)
                if r.visa_ready:
                    visa_ready_cnt += 1

            booking.pax = len(rows)
            booking.visa_total = len(rows)
            booking.passengers = "; ".join(names) if not booking.pii_purged else booking.passengers
            booking.total_due = round(b_total, 2)
            booking.paid = round(b_paid, 2)
            booking.balance = round(max(0.0, b_bal) if not booking.cancelled else b_bal, 2)
        else:
            sheet_gsa_rev += 0.0

        sheet_pax_count += booking.pax
        sheet_total_due += booking.total_due
        sheet_paid += booking.paid
        sheet_balance += booking.balance

    sheet.bookings_count = len(bookings)
    sheet.pax = sheet_pax_count
    sheet.total_due = round(sheet_total_due, 2)
    sheet.paid = round(sheet_paid, 2)
    sheet.balance = round(sheet_balance, 2)
    sheet.comm_fare_total = round(sheet_comm_fare, 2)
    sheet.ttl_rmt_to_pcla = round(sheet_ttl_rmt, 2)
    sheet.gsa_rev_usd = round(sheet_gsa_rev, 2)

    if sheet.balance == 0 and sheet.total_due > 0:
        sheet.status = "Completed"
        sheet.is_overdue = False
        sheet.due_note = "Settled"

    return sheet
