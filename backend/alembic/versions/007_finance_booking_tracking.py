"""Add Finance deposit/final payment tracking and PC-LA remittance fields on bookings

Revision ID: 007_finance_tracking
Revises: 006_separate_ncf_wizard_fields
Create Date: 2026-12-11 21:20:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "007_finance_tracking"
down_revision: Union[str, None] = "006_separate_ncf_wizard_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(table: str, column: sa.Column) -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
    if column.name not in cols:
        op.add_column(table, column)


def upgrade() -> None:
    _add_col_if_missing("bookings", sa.Column("deposit_due_amount", sa.Float(), nullable=True))
    _add_col_if_missing("bookings", sa.Column("deposit_due_date", sa.String(length=40), nullable=False, server_default=""))
    _add_col_if_missing("bookings", sa.Column("deposit_received", sa.Boolean(), nullable=False, server_default=sa.false()))
    _add_col_if_missing("bookings", sa.Column("final_payment_paid", sa.Boolean(), nullable=False, server_default=sa.false()))
    _add_col_if_missing("bookings", sa.Column("remitted_to_pcla", sa.Boolean(), nullable=False, server_default=sa.false()))
    _add_col_if_missing("bookings", sa.Column("remittance_date", sa.String(length=40), nullable=False, server_default=""))
    _add_col_if_missing("bookings", sa.Column("remittance_ref", sa.String(length=80), nullable=False, server_default=""))
    _add_col_if_missing("bookings", sa.Column("remittance_channel", sa.String(length=30), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("bookings", "remittance_channel")
    op.drop_column("bookings", "remittance_ref")
    op.drop_column("bookings", "remittance_date")
    op.drop_column("bookings", "remitted_to_pcla")
    op.drop_column("bookings", "final_payment_paid")
    op.drop_column("bookings", "deposit_received")
    op.drop_column("bookings", "deposit_due_date")
    op.drop_column("bookings", "deposit_due_amount")
