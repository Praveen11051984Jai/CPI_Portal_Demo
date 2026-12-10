"""Add separate NCF pricing item on passengers and category commission overrides on bookings

Revision ID: 006_separate_ncf_wizard_fields
Revises: 005_enterprise_sheet_and_pax_fields
Create Date: 2026-12-10 11:45:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "006_separate_ncf_wizard_fields"
down_revision: Union[str, None] = "005_enterprise_sheet_and_pax_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(table: str, column: sa.Column) -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
    if column.name not in cols:
        op.add_column(table, column)


def upgrade() -> None:
    _add_col_if_missing("bookings", sa.Column("cruise_comm_pct", sa.Float(), nullable=True))
    _add_col_if_missing("bookings", sa.Column("cfw_comm_pct", sa.Float(), nullable=True))
    _add_col_if_missing("bookings", sa.Column("air_comm_pct", sa.Float(), nullable=True))
    _add_col_if_missing("booking_passengers", sa.Column("ncf_amount", sa.Float(), nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("booking_passengers", "ncf_amount")
    op.drop_column("bookings", "air_comm_pct")
    op.drop_column("bookings", "cfw_comm_pct")
    op.drop_column("bookings", "cruise_comm_pct")
