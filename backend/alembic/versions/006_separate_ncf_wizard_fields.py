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


def upgrade() -> None:
    op.add_column("bookings", sa.Column("cruise_comm_pct", sa.Float(), nullable=True))
    op.add_column("bookings", sa.Column("cfw_comm_pct", sa.Float(), nullable=True))
    op.add_column("bookings", sa.Column("air_comm_pct", sa.Float(), nullable=True))
    op.add_column("booking_passengers", sa.Column("ncf_amount", sa.Float(), nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("booking_passengers", "ncf_amount")
    op.drop_column("bookings", "air_comm_pct")
    op.drop_column("bookings", "cfw_comm_pct")
    op.drop_column("bookings", "cruise_comm_pct")
