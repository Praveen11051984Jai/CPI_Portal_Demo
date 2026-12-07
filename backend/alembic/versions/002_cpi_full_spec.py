"""Add CPI full spec tables: booking_passengers, sheet_princess_payments, voyage_cabins, field_change_logs, and extra columns

Revision ID: 002_cpi_full_spec
Revises: 001_initial_schema
Create Date: 2026-12-06 21:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "002_cpi_full_spec"
down_revision: Union[str, None] = "001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("system_settings", sa.Column("idle_logout_minutes", sa.Integer(), nullable=False, server_default="3"))

    op.add_column("payment_sheets", sa.Column("handling_agent_phone", sa.String(length=60), nullable=False, server_default="0917-504-0328"))
    op.add_column("payment_sheets", sa.Column("twid", sa.String(length=30), nullable=False, server_default="AB9"))
    op.add_column("payment_sheets", sa.Column("prepared_by", sa.String(length=80), nullable=False, server_default="MAE"))
    op.add_column("payment_sheets", sa.Column("comm_fare_total", sa.Float(), nullable=False, server_default="0"))
    op.add_column("payment_sheets", sa.Column("ttl_rmt_to_pcla", sa.Float(), nullable=False, server_default="0"))
    op.add_column("payment_sheets", sa.Column("gsa_rev_usd", sa.Float(), nullable=False, server_default="0"))
    op.add_column("payment_sheets", sa.Column("roe", sa.Float(), nullable=False, server_default="55"))
    op.add_column("payment_sheets", sa.Column("govt_tax_roundoff", sa.Float(), nullable=False, server_default="265"))
    op.add_column("payment_sheets", sa.Column("less_remit_aol", sa.Float(), nullable=False, server_default="0"))
    op.add_column("payment_sheets", sa.Column("cancellation_schedule_json", sa.Text(), nullable=False, server_default="[]"))

    op.add_column("bookings", sa.Column("group_code", sa.String(length=80), nullable=False, server_default="TN0 / Cruise Professionals Inc"))
    op.add_column("bookings", sa.Column("issue_date", sa.String(length=40), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("embarkation", sa.String(length=150), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("disembarkation", sa.String(length=150), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("beds", sa.String(length=80), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("deck_group", sa.String(length=60), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("ship_zone", sa.String(length=60), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("agent_comm_pct", sa.Float(), nullable=False, server_default="15"))
    op.add_column("bookings", sa.Column("ncf_comm_pct", sa.Float(), nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("ncf_remit_pct", sa.Float(), nullable=False, server_default="100"))
    op.add_column("bookings", sa.Column("promo_code", sa.String(length=100), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("promo_terms", sa.Text(), nullable=False, server_default=""))
    op.add_column("bookings", sa.Column("cancellations_json", sa.Text(), nullable=False, server_default="[]"))
    op.add_column("bookings", sa.Column("itinerary_json", sa.Text(), nullable=False, server_default="[]"))
    op.add_column("bookings", sa.Column("original_extracted_json", sa.Text(), nullable=False, server_default="{}"))

    op.add_column("payment_requests", sa.Column("amount_scope", sa.String(length=30), nullable=False, server_default="Per Booking"))
    op.add_column("payment_requests", sa.Column("passenger_id", sa.Integer(), nullable=True))
    op.add_column("payment_requests", sa.Column("is_refund", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("payment_requests", sa.Column("or_number", sa.String(length=80), nullable=True))
    op.add_column("payment_requests", sa.Column("payment_date", sa.String(length=30), nullable=True))

    op.create_table(
        "booking_passengers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("booking_code", sa.String(length=32), nullable=False),
        sa.Column("sheet_id", sa.String(length=64), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("full_name", sa.String(length=200), nullable=False),
        sa.Column("age_group", sa.String(length=30), nullable=False, server_default="Adult"),
        sa.Column("dob", sa.String(length=30), nullable=False, server_default=""),
        sa.Column("address", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("email", sa.String(length=150), nullable=False, server_default=""),
        sa.Column("phone", sa.String(length=60), nullable=False, server_default=""),
        sa.Column("member_number", sa.String(length=50), nullable=False, server_default=""),
        sa.Column("polar_opt", sa.String(length=40), nullable=False, server_default=""),
        sa.Column("stateroom_type", sa.String(length=60), nullable=False, server_default=""),
        sa.Column("bkg_date", sa.String(length=30), nullable=False, server_default=""),
        sa.Column("visa_ready", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("cruise_rate", sa.Float(), nullable=False, server_default="0"),
        sa.Column("base_fare", sa.Float(), nullable=False, server_default="0"),
        sa.Column("fcc_goodwill", sa.Float(), nullable=False, server_default="0"),
        sa.Column("new_fare", sa.Float(), nullable=False, server_default="0"),
        sa.Column("agent_comm_pct", sa.Float(), nullable=False, server_default="15"),
        sa.Column("less_agt", sa.Float(), nullable=False, server_default="0"),
        sa.Column("net_cruise", sa.Float(), nullable=False, server_default="0"),
        sa.Column("cfw", sa.Float(), nullable=False, server_default="0"),
        sa.Column("trfs", sa.Float(), nullable=False, server_default="0"),
        sa.Column("pckgs", sa.Float(), nullable=False, server_default="0"),
        sa.Column("flight_choice", sa.Float(), nullable=False, server_default="0"),
        sa.Column("air_fees", sa.Float(), nullable=False, server_default="0"),
        sa.Column("port_expenses", sa.Float(), nullable=False, server_default="0"),
        sa.Column("govt_taxes", sa.Float(), nullable=False, server_default="0"),
        sa.Column("total_due", sa.Float(), nullable=False, server_default="0"),
        sa.Column("dep_fcd", sa.Float(), nullable=False, server_default="0"),
        sa.Column("full_paid", sa.Float(), nullable=False, server_default="0"),
        sa.Column("balance_due", sa.Float(), nullable=False, server_default="0"),
        sa.Column("comm_fare", sa.Float(), nullable=False, server_default="0"),
        sa.Column("ttl_rmt_to_pcla", sa.Float(), nullable=False, server_default="0"),
        sa.Column("gsa_rev", sa.Float(), nullable=False, server_default="0"),
        sa.Column("onboard_credit", sa.Float(), nullable=False, server_default="0"),
        sa.Column("orig_cruise_rate", sa.Float(), nullable=False, server_default="0"),
        sa.Column("orig_port_expenses", sa.Float(), nullable=False, server_default="0"),
        sa.Column("orig_govt_taxes", sa.Float(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["booking_code"], ["bookings.code"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_booking_passengers_booking_code", "booking_passengers", ["booking_code"])
    op.create_index("ix_booking_passengers_sheet_id", "booking_passengers", ["sheet_id"])

    op.create_table(
        "sheet_princess_payments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("sheet_id", sa.String(length=64), nullable=False),
        sa.Column("pay_date", sa.String(length=30), nullable=False),
        sa.Column("booking_code", sa.String(length=32), nullable=False),
        sa.Column("rmtnce", sa.Float(), nullable=False, server_default="0"),
        sa.Column("cc", sa.Float(), nullable=False, server_default="0"),
        sa.Column("floating", sa.Float(), nullable=False, server_default="0"),
        sa.Column("amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("notes", sa.String(length=200), nullable=False, server_default=""),
        sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sheet_princess_payments_sheet_id", "sheet_princess_payments", ["sheet_id"])

    op.create_table(
        "voyage_cabins",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("voyage", sa.String(length=40), nullable=False),
        sa.Column("ship", sa.String(length=100), nullable=False),
        sa.Column("destination", sa.String(length=200), nullable=False),
        sa.Column("sailing_date", sa.String(length=40), nullable=False),
        sa.Column("embarkation", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("disembarkation", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("cabin_number", sa.String(length=40), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("deck", sa.String(length=40), nullable=False, server_default="Middle"),
        sa.Column("zone", sa.String(length=60), nullable=False, server_default="Mid-Ship"),
        sa.Column("max_berths", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("base_fare_usd", sa.Float(), nullable=False, server_default="0"),
        sa.Column("ncf_usd", sa.Float(), nullable=False, server_default="0"),
        sa.Column("taxes_usd", sa.Float(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="Available"),
        sa.Column("notes", sa.String(length=200), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_voyage_cabins_voyage", "voyage_cabins", ["voyage"])

    op.create_table(
        "field_change_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=False),
        sa.Column("field_name", sa.String(length=100), nullable=False),
        sa.Column("old_value", sa.Text(), nullable=False, server_default=""),
        sa.Column("new_value", sa.Text(), nullable=False, server_default=""),
        sa.Column("changed_by", sa.String(length=150), nullable=False),
        sa.Column("changed_at", sa.String(length=32), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_field_change_logs_entity_type", "field_change_logs", ["entity_type"])
    op.create_index("ix_field_change_logs_entity_id", "field_change_logs", ["entity_id"])


def downgrade() -> None:
    op.drop_table("field_change_logs")
    op.drop_table("voyage_cabins")
    op.drop_table("sheet_princess_payments")
    op.drop_table("booking_passengers")
