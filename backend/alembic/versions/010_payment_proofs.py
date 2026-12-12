"""Add proof_url to booking CPI and PCLAX payment history tables

Revision ID: 010_payment_proofs
Revises: 009_booking_9_tabs
Create Date: 2026-12-12 16:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "010_payment_proofs"
down_revision: Union[str, None] = "009_booking_9_tabs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(table: str, column: sa.Column) -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
    if column.name not in cols:
        op.add_column(table, column)


def upgrade() -> None:
    _add_col_if_missing("booking_cpi_payments", sa.Column("proof_url", sa.String(length=500), nullable=True))
    _add_col_if_missing("booking_pclax_payments", sa.Column("proof_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("booking_pclax_payments", "proof_url")
    op.drop_column("booking_cpi_payments", "proof_url")
