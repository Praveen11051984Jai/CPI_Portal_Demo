"""Enterprise booking detail, sheet banks, CPI ledger rows, and passenger name split fields

Revision ID: 005_enterprise_sheet_and_pax_fields
Revises: 004_v01_snapshots_and_approval
Create Date: 2026-12-09 22:10:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "005_enterprise_sheet_and_pax_fields"
down_revision: Union[str, None] = "004_v01_snapshots_and_approval"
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
    _add_col_if_missing("payment_sheets", sa.Column("bank_accounts_json", sa.Text(), nullable=False, server_default="[]"))

    _add_col_if_missing("bookings", sa.Column("stateroom_type", sa.String(length=60), nullable=False, server_default=""))
    _add_col_if_missing("bookings", sa.Column("handling_agent", sa.String(length=150), nullable=False, server_default=""))

    _add_col_if_missing("booking_passengers", sa.Column("title", sa.String(length=20), nullable=False, server_default=""))
    _add_col_if_missing("booking_passengers", sa.Column("last_name", sa.String(length=100), nullable=False, server_default=""))
    _add_col_if_missing("booking_passengers", sa.Column("first_middle_name", sa.String(length=120), nullable=False, server_default=""))
    _add_col_if_missing("booking_passengers", sa.Column("orig_full_name", sa.String(length=200), nullable=False, server_default=""))
    _add_col_if_missing("booking_passengers", sa.Column("special_services", sa.Float(), nullable=False, server_default="0"))

    _add_col_if_missing("field_change_logs", sa.Column("orig_pdf_value", sa.Text(), nullable=False, server_default=""))

    if not insp.has_table("sheet_cpi_payments"):
        op.create_table(
            "sheet_cpi_payments",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("sheet_id", sa.String(length=64), nullable=False),
            sa.Column("or_number", sa.String(length=80), nullable=False, server_default=""),
            sa.Column("description", sa.String(length=200), nullable=False),
            sa.Column("pay_date", sa.String(length=30), nullable=False),
            sa.Column("amount_usd", sa.Float(), nullable=False, server_default="0"),
            sa.Column("entry_type", sa.String(length=30), nullable=False, server_default="Manual"),
            sa.ForeignKeyConstraint(["sheet_id"], ["payment_sheets.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_sheet_cpi_payments_sheet_id", "sheet_cpi_payments", ["sheet_id"])


def downgrade() -> None:
    op.drop_index("ix_sheet_cpi_payments_sheet_id", table_name="sheet_cpi_payments")
    op.drop_table("sheet_cpi_payments")

    op.drop_column("field_change_logs", "orig_pdf_value")

    op.drop_column("booking_passengers", "special_services")
    op.drop_column("booking_passengers", "orig_full_name")
    op.drop_column("booking_passengers", "first_middle_name")
    op.drop_column("booking_passengers", "last_name")
    op.drop_column("booking_passengers", "title")

    op.drop_column("bookings", "handling_agent")
    op.drop_column("bookings", "stateroom_type")

    op.drop_column("payment_sheets", "bank_accounts_json")
