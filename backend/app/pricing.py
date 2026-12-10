"""Exact CPI V0.1 Excel workbook pricing, commission & snapshot calculation engine."""
import json
from typing import List
from sqlalchemy.orm import Session

from app.models import Booking, BookingPassenger, PaymentSheet, SystemSettings


def _negate_payment(val: float | None) -> float:
    """Preserve negative sign convention for U (Deposit) and V (Full Payment) even on positive input."""
    v = float(val or 0.0)
    if v > 0:
        return round(-v, 2)
    return round(v, 2)


def recompute_passenger(
    pax: BookingPassenger,
    settings: SystemSettings,
    sheet: PaymentSheet,
    booking: Booking,
) -> BookingPassenger:
    """Reproduce exact CPI V0.1 & Excel AGENT sheet row formulas (H..Z)."""
    pax.dep_fcd = _negate_payment(pax.dep_fcd)
    pax.full_paid = _negate_payment(pax.full_paid)
    pax.onboard_credit = float(pax.onboard_credit or 0.0)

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
        pax.special_services = 0.0
        pax.port_expenses = 0.0
        pax.ncf_amount = 0.0
        pax.govt_taxes = 0.0
        pax.princess_total_fare = 0.0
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
    pax.special_services = float(getattr(pax, "special_services", 0.0) or 0.0)
    pax.port_expenses = float(pax.port_expenses or 0.0)
    pax.ncf_amount = float(getattr(pax, "ncf_amount", 0.0) or 0.0)
    pax.govt_taxes = float(pax.govt_taxes or 0.0)

    promo_type = (getattr(booking, "promo_discount_type", "amount") or "amount").lower()
    promo_val = float(getattr(booking, "promo_discount_value", 0.0) or 0.0)
    if promo_val > 0:
        if promo_type == "percent":
            pax.promo_discount = round(pax.cruise_rate * (promo_val / 100.0), 2)
        else:
            pax.promo_discount = round(promo_val, 2)
    else:
        pax.promo_discount = 0.0

    # H -> Cruise Rate (Base Fare); I -> FCC/Goodwill/Promo; J = H + I; K = -J*(K6/100); L = H + K (or H-promo + K)
    col_i = round(pax.fcc_goodwill - pax.promo_discount, 2)
    pax.new_fare = max(0.0, round(pax.cruise_rate + col_i, 2))
    pct = 15.0 if pax.agent_comm_pct is None else float(pax.agent_comm_pct)
    pax.agent_comm_pct = pct
    pax.less_agt = round(-pax.new_fare * (pct / 100.0), 2)
    if pax.promo_discount > 0:
        pax.net_cruise = round(max(0.0, pax.cruise_rate - pax.promo_discount) + pax.less_agt, 2)
    else:
        pax.net_cruise = round(pax.cruise_rate + pax.less_agt, 2)

    # Princess Total Fare = Base Fare + Taxes + Fees (before NCF)
    raw_taxes = float(getattr(pax, "raw_govt_taxes", 0.0) or 0.0)
    raw_fees = float(getattr(pax, "raw_req_cruise_fees", 0.0) or 0.0)
    taxes_and_fees = pax.govt_taxes if pax.govt_taxes > 0 else round(raw_taxes + raw_fees, 2)
    pax.govt_taxes = taxes_and_fees
    pax.princess_total_fare = round(pax.cruise_rate + taxes_and_fees, 2)

    # T = SUM(L:S) + NCF (Onboard Credit is informational only — never added or deducted)
    pax.total_due = round(
        pax.net_cruise
        + pax.cfw
        + pax.trfs
        + pax.pckgs
        + pax.flight_choice
        + pax.air_fees
        + pax.special_services
        + pax.port_expenses
        + pax.ncf_amount
        + pax.govt_taxes,
        2,
    )
    # W = T + U + V
    pax.balance_due = round(pax.total_due + pax.dep_fcd + pax.full_paid, 2)
    # X = J
    pax.comm_fare = pax.new_fare

    cruise_comm = float(booking.cruise_comm_pct) if getattr(booking, "cruise_comm_pct", None) is not None else float(settings.comm_cruise)
    cfw_comm = float(booking.cfw_comm_pct) if getattr(booking, "cfw_comm_pct", None) is not None else float(settings.comm_cfw)
    air_comm = float(booking.air_comm_pct) if getattr(booking, "air_comm_pct", None) is not None else float(settings.comm_air)
    remit_cruise = (100.0 - cruise_comm) / 100.0
    remit_cfw = (100.0 - cfw_comm) / 100.0
    remit_air = (100.0 - air_comm) / 100.0
    remit_ncf = (booking.ncf_remit_pct if booking.ncf_remit_pct is not None else settings.remit_ncf) / 100.0

    tax_roundoff = (
        sheet.govt_tax_roundoff
        if sheet and sheet.govt_tax_roundoff and sheet.govt_tax_roundoff > 0
        else pax.govt_taxes
    )

    pax.ttl_rmt_to_pcla = round(
        (pax.comm_fare * remit_cruise)
        + (pax.cfw * remit_cfw)
        + (pax.pckgs * remit_air)
        + (pax.ncf_amount * remit_ncf)
        + pax.trfs
        + pax.flight_choice
        + pax.air_fees
        + pax.port_expenses
        + pax.special_services
        + tax_roundoff,
        2,
    )
    pax.gsa_rev = round(pax.total_due - pax.ttl_rmt_to_pcla, 2)
    return pax


def build_calculation_snapshot(
    booking: Booking,
    rows: List[BookingPassenger],
    sheet: PaymentSheet,
    settings: SystemSettings,
) -> str:
    """Build JSON snapshot of columns H..Z + PHP ROE result."""
    roe = float(sheet.roe or settings.roe or 55.0)
    pax_snaps = []
    for r in rows:
        pax_snaps.append({
            "passenger": r.full_name,
            "H_cruise_rate": r.cruise_rate,
            "I_fcc_goodwill_promo": round(r.fcc_goodwill - r.promo_discount, 2),
            "J_new_fare": r.new_fare,
            "K6_agent_comm_pct": r.agent_comm_pct,
            "K_less_agt": r.less_agt,
            "L_net_cruise": r.net_cruise,
            "M_cfw": r.cfw,
            "N_trfs": r.trfs,
            "O_pckgs": r.pckgs,
            "P_flight_choice": r.flight_choice,
            "Q_air_fees": r.air_fees,
            "R_port_expenses": r.port_expenses,
            "NCF": r.ncf_amount,
            "S_govt_taxes_fees": r.govt_taxes,
            "T_total_due": r.total_due,
            "U_dep_fcd": r.dep_fcd,
            "V_full_paid": r.full_paid,
            "W_balance_due": r.balance_due,
            "X_comm_fare": r.comm_fare,
            "Y_ttl_rmt_to_pcla": r.ttl_rmt_to_pcla,
            "Z_gsa_rev": r.gsa_rev,
            "obc_info_only": r.onboard_credit,
            "princess_total_fare": r.princess_total_fare,
            "final_fare": round(r.princess_total_fare + r.port_expenses + r.ncf_amount, 2),
        })

    totals_gsa = round(sum(r.gsa_rev for r in rows), 2)
    c_comm = float(booking.cruise_comm_pct) if getattr(booking, "cruise_comm_pct", None) is not None else float(settings.comm_cruise)
    cf_comm = float(booking.cfw_comm_pct) if getattr(booking, "cfw_comm_pct", None) is not None else float(settings.comm_cfw)
    a_comm = float(booking.air_comm_pct) if getattr(booking, "air_comm_pct", None) is not None else float(settings.comm_air)
    snapshot = {
        "booking_code": booking.code,
        "roe_php_per_usd": roe,
        "remittance_rates": {
            "cruise_comm_pct": c_comm,
            "cruise_remit_pct": 100.0 - c_comm,
            "cfw_comm_pct": cf_comm,
            "cfw_remit_pct": 100.0 - cf_comm,
            "air_comm_pct": a_comm,
            "air_remit_pct": 100.0 - a_comm,
            "ncf_remit_pct": booking.ncf_remit_pct,
        },
        "totals": {
            "H_cruise_rate": round(sum(r.cruise_rate for r in rows), 2),
            "J_new_fare": round(sum(r.new_fare for r in rows), 2),
            "K_less_agt": round(sum(r.less_agt for r in rows), 2),
            "L_net_cruise": round(sum(r.net_cruise for r in rows), 2),
            "R_port_expenses": round(sum(r.port_expenses for r in rows), 2),
            "NCF": round(sum(r.ncf_amount for r in rows), 2),
            "S_taxes_fees": round(sum(r.govt_taxes for r in rows), 2),
            "princess_total_fare": round(sum(r.princess_total_fare for r in rows), 2),
            "final_fare": round(sum(r.princess_total_fare + r.port_expenses + r.ncf_amount for r in rows), 2),
            "T_total_due": round(sum(r.total_due for r in rows), 2),
            "U_dep_fcd": round(sum(r.dep_fcd for r in rows), 2),
            "V_full_paid": round(sum(r.full_paid for r in rows), 2),
            "W_balance_due": round(sum(r.balance_due for r in rows), 2),
            "X_comm_fare": round(sum(r.comm_fare for r in rows), 2),
            "Y_ttl_rmt_to_pcla": round(sum(r.ttl_rmt_to_pcla for r in rows), 2),
            "Z_gsa_rev_usd": totals_gsa,
            "gsa_rev_php": round(totals_gsa * roe, 2),
            "obc_info_only": round(sum(r.onboard_credit for r in rows), 2),
        },
        "passengers": pax_snaps,
    }
    return json.dumps(snapshot)


def build_corrected_values_snapshot(booking: Booking, rows: List[BookingPassenger]) -> str:
    """Store manual verification edits + NCF entered separately from immutable original_extracted_json."""
    return json.dumps({
        "booking_code": booking.code,
        "agent_comm_pct": booking.agent_comm_pct,
        "ncf_comm_pct": booking.ncf_comm_pct,
        "ncf_remit_pct": booking.ncf_remit_pct,
        "promo_code": booking.promo_code,
        "promo_discount_type": booking.promo_discount_type,
        "promo_discount_value": booking.promo_discount_value,
        "ncf_total": round(sum(r.port_expenses + r.ncf_amount for r in rows), 2),
        "taxes_and_fees_total": round(sum(r.govt_taxes for r in rows), 2),
        "passengers": [
            {
                "full_name": r.full_name,
                "cruise_rate": r.cruise_rate,
                "fcc_goodwill": r.fcc_goodwill,
                "agent_comm_pct": r.agent_comm_pct,
                "port_expenses": r.port_expenses,
                "ncf_amount": r.ncf_amount,
                "govt_taxes_fees": r.govt_taxes,
                "onboard_credit": r.onboard_credit,
            }
            for r in rows
        ],
    })


def recompute_sheet_totals(db: Session, sheet_id: str) -> PaymentSheet | None:
    """Recompute all passenger rows, bookings, sheet totals, and calculation snapshots (preserving original_extracted_json)."""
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
            for r in rows:
                recompute_passenger(r, settings, sheet, booking)
                b_total += r.total_due
                b_paid += abs(r.dep_fcd + r.full_paid)
                b_bal += r.balance_due
                sheet_comm_fare += r.comm_fare
                sheet_ttl_rmt += r.ttl_rmt_to_pcla
                sheet_gsa_rev += r.gsa_rev
                names.append(r.full_name)

            booking.pax = len(rows)
            booking.visa_total = len(rows)
            booking.passengers = "; ".join(names) if not booking.pii_purged else booking.passengers
            booking.total_due = round(b_total, 2)
            booking.paid = round(b_paid, 2)
            booking.balance = round(max(0.0, b_bal) if not booking.cancelled else b_bal, 2)
            booking.calculation_snapshot_json = build_calculation_snapshot(booking, rows, sheet, settings)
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

    if sheet.balance == 0 and sheet.total_due > 0 and sheet.status != "Completed":
        sheet.status = "Completed"
        sheet.is_overdue = False
        sheet.due_note = "Settled"

    return sheet
