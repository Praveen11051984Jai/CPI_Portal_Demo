"""Initial schema for Cruise Professionals, Inc Enterprise Suite

Revision ID: 001_initial_schema
Revises: 
Create Date: 2026-12-06 17:45:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("username", sa.String(length=80), nullable=False),
        sa.Column("email", sa.String(length=150), nullable=True),
        sa.Column("initials", sa.String(length=10), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=50), nullable=False),
        sa.Column("approver", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)

    op.create_table(
        "system_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("comm_cruise", sa.Float(), nullable=False),
        sa.Column("remit_cruise", sa.Float(), nullable=False),
        sa.Column("comm_cfw", sa.Float(), nullable=False),
        sa.Column("remit_cfw", sa.Float(), nullable=False),
        sa.Column("comm_air", sa.Float(), nullable=False),
        sa.Column("remit_air", sa.Float(), nullable=False),
        sa.Column("comm_ncf", sa.Float(), nullable=False),
        sa.Column("remit_ncf", sa.Float(), nullable=False),
        sa.Column("remit_special", sa.Float(), nullable=False),
        sa.Column("default_agent_comm", sa.Float(), nullable=False),
        sa.Column("govt_taxes_usd", sa.Float(), nullable=False),
        sa.Column("roe", sa.Float(), nullable=False),
        sa.Column("full_payment_due_days", sa.Integer(), nullable=False),
        sa.Column("max_due_days", sa.Integer(), nullable=False),
        sa.Column("dashboard_highlight_days", sa.Integer(), nullable=False),
        sa.Column("delete_personal_data_days", sa.Integer(), nullable=False),
        sa.Column("keep_records_years", sa.Integer(), nullable=False),
        sa.Column("map_deposit", sa.String(length=50), nullable=False),
        sa.Column("map_final", sa.String(length=50), nullable=False),
        sa.Column("map_additional", sa.String(length=50), nullable=False),
        sa.Column("passenger_copy_totals", sa.String(length=120), nullable=False),
        sa.Column("dining_text", sa.Text(), nullable=False),
        sa.Column("promo_conditions", sa.Text(), nullable=False),
        sa.Column("important_notes", sa.Text(), nullable=False),
        sa.Column("fixed_notes", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "payment_sheets",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("subtitle", sa.String(length=300), nullable=False),
        sa.Column("voyage", sa.String(length=40), nullable=False),
        sa.Column("sailing_date", sa.String(length=40), nullable=False),
        sa.Column("sailing_dt", sa.Date(), nullable=True),
        sa.Column("ship", sa.String(length=100), nullable=False),
        sa.Column("bookings_count", sa.Integer(), nullable=False),
        sa.Column("pax", sa.Integer(), nullable=False),
        sa.Column("total_due", sa.Float(), nullable=False),
        sa.Column("paid", sa.Float(), nullable=False),
        sa.Column("balance", sa.Float(), nullable=False),
        sa.Column("full_payment_due", sa.String(length=40), nullable=False),
        sa.Column("due_note", sa.String(length=80), nullable=False),
        sa.Column("is_overdue", sa.Boolean(), nullable=False),
        sa.Column("days_until_due", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_payment_sheets_voyage", "payment_sheets", ["voyage"])

    op.create_table(
        "bookings",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False),
        sa.Column("sheet_id", sa.String(length=64), nullable=False),
        sa.Column("sheet_name", sa.String(length=200), nullable=False),
        sa.Column("voyage", sa.String(length=40), nullable=False),
        sa.Column("sailing", sa.String(length=40), nullable=False),
        sa.Column("sailing_dt", sa.Date(), nullable=True),
        sa.Column("ship", sa.String(length=100), nullable=False),
        sa.Column("cabin", sa.String(length=100), nullable=False),
        sa.Column("passengers", sa.Text(), nullable=False),
        sa.Column("pii_purged", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("pii_purged_at", sa.DateTime(), nullable=True),
        sa.Column("pax", sa.Integer(), nullable=False),
        sa.Column("total_due", sa.Float(), nullable=False),
        sa.Column("paid", sa.Float(), nullable=False),
        sa.Column("balance", sa.Float(), nullable=False),
        sa.Column("due_date", sa.String(length=40), nullable=False),
        sa.Column("due_note", sa.String(length=80), nullable=False),
        sa.Column("is_overdue", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(length=80), nullable=False),
        sa.Column("visa_ready", sa.Integer(), nullable=False),
        sa.Column("visa_total", sa.Integer(), nullable=False),
        sa.Column("cancelled", sa.Boolean(), nullable=False),
        sa.Column("confirmation_pdf_url", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"]),
        sa.PrimaryKeyConstraint("code"),
    )
    op.create_index("ix_bookings_sheet_id", "bookings", ["sheet_id"])

    op.create_table(
        "payment_requests",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("booking_code", sa.String(length=32), nullable=False),
        sa.Column("sheet_id", sa.String(length=64), nullable=False),
        sa.Column("sheet_name", sa.String(length=200), nullable=False),
        sa.Column("type", sa.String(length=40), nullable=False),
        sa.Column("mode", sa.String(length=40), nullable=False),
        sa.Column("column", sa.String(length=40), nullable=False),
        sa.Column("amount_usd", sa.Float(), nullable=False),
        sa.Column("date", sa.String(length=20), nullable=False),
        sa.Column("submitted_by", sa.String(length=150), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("reject_reason", sa.Text(), nullable=False),
        sa.Column("proof_url", sa.String(length=500), nullable=True),
        sa.Column("approved_by", sa.String(length=150), nullable=True),
        sa.Column("posted_by", sa.String(length=150), nullable=True),
        sa.Column("posted_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["booking_code"], ["bookings.code"]),
        sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_payment_requests_booking_code", "payment_requests", ["booking_code"])
    op.create_index("ix_payment_requests_sheet_id", "payment_requests", ["sheet_id"])

    op.create_table(
        "leads",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("email", sa.String(length=150), nullable=False),
        sa.Column("phone", sa.String(length=60), nullable=False),
        sa.Column("source", sa.String(length=60), nullable=False),
        sa.Column("voyage", sa.String(length=160), nullable=False),
        sa.Column("sheet_id", sa.String(length=64), nullable=False),
        sa.Column("pax", sa.Integer(), nullable=False),
        sa.Column("est_value_usd", sa.Float(), nullable=False),
        sa.Column("next_follow_up", sa.String(length=30), nullable=False),
        sa.Column("temp", sa.String(length=20), nullable=False),
        sa.Column("stage", sa.String(length=40), nullable=False),
        sa.Column("assigned_rep", sa.String(length=100), nullable=False),
        sa.Column("converted_booking_code", sa.String(length=32), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "lead_notes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("lead_id", sa.String(length=32), nullable=False),
        sa.Column("date", sa.String(length=30), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("author", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["lead_id"], ["leads.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "employees",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("role", sa.String(length=120), nullable=False),
        sa.Column("dept", sa.String(length=80), nullable=False),
        sa.Column("email", sa.String(length=150), nullable=False),
        sa.Column("phone", sa.String(length=60), nullable=False),
        sa.Column("join_date", sa.String(length=30), nullable=False),
        sa.Column("base_salary_php", sa.Float(), nullable=False),
        sa.Column("comm_php", sa.Float(), nullable=False),
        sa.Column("deductions_php", sa.Float(), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("attendance", sa.String(length=40), nullable=False),
        sa.Column("check_in", sa.String(length=30), nullable=False),
        sa.Column("payroll_status", sa.String(length=30), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "leave_requests",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("emp_id", sa.String(length=32), nullable=False),
        sa.Column("emp_name", sa.String(length=150), nullable=False),
        sa.Column("type", sa.String(length=40), nullable=False),
        sa.Column("dates", sa.String(length=100), nullable=False),
        sa.Column("days", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("decided_by", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["emp_id"], ["employees.id"]),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "onboarding_items",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "ncf_rates",
        sa.Column("voyage", sa.String(length=40), nullable=False),
        sa.Column("ncf_usd", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("voyage"),
    )

    op.create_table(
        "notifications",
        sa.Column("id", sa.String(length=40), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("time_label", sa.String(length=60), nullable=False),
        sa.Column("read", sa.Boolean(), nullable=False),
        sa.Column("action_label", sa.String(length=80), nullable=False),
        sa.Column("action_type", sa.String(length=40), nullable=False),
        sa.Column("action_target", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("time", sa.String(length=32), nullable=False),
        sa.Column("user", sa.String(length=150), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("action", sa.String(length=100), nullable=False),
        sa.Column("details", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    for tbl in [
        "audit_logs",
        "notifications",
        "ncf_rates",
        "onboarding_items",
        "leave_requests",
        "employees",
        "lead_notes",
        "leads",
        "payment_requests",
        "bookings",
        "payment_sheets",
        "system_settings",
        "users",
    ]:
        op.drop_table(tbl)
