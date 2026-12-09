"""Add V0.1 snapshot retention JSONs, raw Princess tax/fee fields, and audit reason/metadata

Revision ID: 004_v01_snapshots_and_approval
Revises: 003_agent_isolation_and_promo
Create Date: 2026-12-09 21:25:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "004_v01_snapshots_and_approval"
down_revision: Union[str, None] = "003_agent_isolation_and_promo"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("corrected_values_json", sa.Text(), nullable=False, server_default="{}"))
    op.add_column("bookings", sa.Column("calculation_snapshot_json", sa.Text(), nullable=False, server_default="{}"))

    op.add_column("booking_passengers", sa.Column("raw_govt_taxes", sa.Float(), nullable=False, server_default="0"))
    op.add_column("booking_passengers", sa.Column("raw_req_cruise_fees", sa.Float(), nullable=False, server_default="0"))
    op.add_column("booking_passengers", sa.Column("princess_total_fare", sa.Float(), nullable=False, server_default="0"))

    op.add_column("field_change_logs", sa.Column("reason", sa.Text(), nullable=False, server_default=""))
    op.add_column("field_change_logs", sa.Column("metadata_json", sa.Text(), nullable=False, server_default="{}"))


def downgrade() -> None:
    op.drop_column("field_change_logs", "metadata_json")
    op.drop_column("field_change_logs", "reason")

    op.drop_column("booking_passengers", "princess_total_fare")
    op.drop_column("booking_passengers", "raw_req_cruise_fees")
    op.drop_column("booking_passengers", "raw_govt_taxes")

    op.drop_column("bookings", "calculation_snapshot_json")
    op.drop_column("bookings", "corrected_values_json")
