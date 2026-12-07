"""Data Retention CLI & Service for Cruise Professionals, Inc.

Enforces:
- 90-day post-sailing passenger PII purge (redacts passenger names, DOB, address, email, phone)
- 10-year financial payment records retention window
"""
import argparse
from datetime import date, datetime, timedelta
from typing import Dict

from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import SessionLocal
from app.models import Booking, BookingPassenger, PaymentRequest, SystemSettings


def run_retention_policy(
    db: Session,
    actor: str = "Retention CLI",
    dry_run: bool = False,
    purge_expired_payments: bool = False,
) -> Dict[str, int]:
    settings = db.query(SystemSettings).first()
    pii_days = settings.delete_personal_data_days if settings else 90
    keep_years = settings.keep_records_years if settings else 10

    today = date.today()
    pii_cutoff = today - timedelta(days=pii_days)
    payment_cutoff = datetime.now() - timedelta(days=keep_years * 365)

    due_bookings = (
        db.query(Booking)
        .filter(
            Booking.sailing_dt.is_not(None),
            Booking.sailing_dt <= pii_cutoff,
            Booking.pii_purged.is_(False),
        )
        .all()
    )

    purged_pii_count = 0
    for booking in due_bookings:
        if not dry_run:
            booking.passengers = f"[PURGED - {pii_days}D RETENTION]"
            booking.pii_purged = True
            booking.pii_purged_at = datetime.now()
            pax_rows = (
                db.query(BookingPassenger)
                .filter(BookingPassenger.booking_code == booking.code)
                .all()
            )
            for p in pax_rows:
                p.full_name = f"[PURGED - {pii_days}D RETENTION]"
                p.dob = ""
                p.address = ""
                p.email = ""
                p.phone = ""
                p.member_number = ""
        purged_pii_count += 1

    expired_payments = (
        db.query(PaymentRequest)
        .filter(PaymentRequest.created_at <= payment_cutoff)
        .all()
    )
    archived_payments_count = len(expired_payments)
    if purge_expired_payments and not dry_run:
        for pr in expired_payments:
            db.delete(pr)

    if not dry_run:
        log_audit(
            db,
            actor,
            "Retention",
            "Retention Policy Run",
            f"Checked {pii_days}-day PII purge ({purged_pii_count} purged) & "
            f"{keep_years}-year payment retention ({archived_payments_count} expired)",
        )
        db.commit()

    return {
        "pii_days_policy": pii_days,
        "keep_records_years": keep_years,
        "purged_passengers_count": purged_pii_count,
        "expired_payments_count": archived_payments_count,
        "dry_run": int(dry_run),
    }


def main():
    parser = argparse.ArgumentParser(description="CPI 90-day PII / 10-year Payment Retention CLI")
    parser.add_argument("--dry-run", action="store_true", help="Report due records without modifying database")
    parser.add_argument(
        "--purge-expired-payments",
        action="store_true",
        help="Delete payment records older than the 10-year retention window",
    )
    args = parser.parse_args()

    db = SessionLocal()
    try:
        result = run_retention_policy(
            db,
            actor="Retention CLI",
            dry_run=args.dry_run,
            purge_expired_payments=args.purge_expired_payments,
        )
        print("CPI Data Retention Summary:", result)
    finally:
        db.close()


if __name__ == "__main__":
    main()
