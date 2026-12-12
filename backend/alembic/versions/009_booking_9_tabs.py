"""Add 9-tab Booking Detail workspace columns, passport/visa doc URLs, and CPI/PCLAX payment ledgers

Revision ID: 009_booking_9_tabs
Revises: 008_employee_hub
Create Date: 2026-12-12 13:10:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "009_booking_9_tabs"
down_revision: Union[str, None] = "008_employee_hub"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(table: str, column: sa.Column) -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
    if column.name not in cols:
        op.add_column(table, column)


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    _add_col_if_missing("bookings", sa.Column("additional_notes", sa.Text(), nullable=False, server_default=""))
    _add_col_if_missing("bookings", sa.Column("checklist_json", sa.Text(), nullable=False, server_default="[]"))
    _add_col_if_missing("bookings", sa.Column("internal_roe", sa.Float(), nullable=False, server_default="60"))

    _add_col_if_missing("booking_passengers", sa.Column("passport_url", sa.String(length=500), nullable=True))
    _add_col_if_missing("booking_passengers", sa.Column("visa_url", sa.String(length=500), nullable=True))

    if not insp.has_table("booking_cpi_payments"):
        op.create_table(
            "booking_cpi_payments",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("booking_code", sa.String(length=32), nullable=False),
            sa.Column("pay_date", sa.String(length=30), nullable=False),
            sa.Column("description", sa.String(length=200), nullable=False),
            sa.Column("mode_of_payment", sa.String(length=60), nullable=False, server_default="Bank Deposit"),
            sa.Column("amount_usd", sa.Float(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(["booking_code"], ["bookings.code"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_booking_cpi_payments_booking_code", "booking_cpi_payments", ["booking_code"])

    if not insp.has_table("booking_pclax_payments"):
        op.create_table(
            "booking_pclax_payments",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("booking_code", sa.String(length=32), nullable=False),
            sa.Column("pay_date", sa.String(length=30), nullable=False),
            sa.Column("description", sa.String(length=200), nullable=False),
            sa.Column("mode_of_payment", sa.String(length=60), nullable=False, server_default="Company CC - GJN"),
            sa.Column("amount_usd", sa.Float(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(["booking_code"], ["bookings.code"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_booking_pclax_payments_booking_code", "booking_pclax_payments", ["booking_code"])


def downgrade() -> None:
    op.drop_index("ix_booking_pclax_payments_booking_code", table_name="booking_pclax_payments")
    op.drop_table("booking_pclax_payments")
    op.drop_index("ix_booking_cpi_payments_booking_code", table_name="booking_cpi_payments")
    op.drop_table("booking_cpi_payments")
    op.drop_column("booking_passengers", "visa_url")
    op.drop_column("booking_passengers", "passport_url")
    op.drop_column("bookings", "internal_roe")
    op.drop_column("bookings", "checklist_json")
    op.drop_column("bookings", "additional_notes")
