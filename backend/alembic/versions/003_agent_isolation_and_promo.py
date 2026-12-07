"""Add owner_agent isolation fields and dynamic promo discount columns

Revision ID: 003_agent_isolation_and_promo
Revises: 002_cpi_full_spec
Create Date: 2026-12-07 22:55:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "003_agent_isolation_and_promo"
down_revision: Union[str, None] = "002_cpi_full_spec"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("payment_sheets", sa.Column("owner_agent", sa.String(length=80), nullable=True))
    op.add_column("payment_sheets", sa.Column("created_by_user_id", sa.Integer(), nullable=True))
    op.create_index("ix_payment_sheets_owner_agent", "payment_sheets", ["owner_agent"])

    op.add_column("bookings", sa.Column("promo_discount_type", sa.String(length=20), nullable=False, server_default="amount"))
    op.add_column("bookings", sa.Column("promo_discount_value", sa.Float(), nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("owner_agent", sa.String(length=80), nullable=True))
    op.add_column("bookings", sa.Column("created_by_user_id", sa.Integer(), nullable=True))
    op.create_index("ix_bookings_owner_agent", "bookings", ["owner_agent"])

    op.add_column("booking_passengers", sa.Column("promo_discount", sa.Float(), nullable=False, server_default="0"))

    op.add_column("payment_requests", sa.Column("owner_agent", sa.String(length=80), nullable=True))
    op.add_column("payment_requests", sa.Column("created_by_user_id", sa.Integer(), nullable=True))
    op.create_index("ix_payment_requests_owner_agent", "payment_requests", ["owner_agent"])

    op.add_column("leads", sa.Column("owner_agent", sa.String(length=80), nullable=True))
    op.add_column("leads", sa.Column("created_by_user_id", sa.Integer(), nullable=True))
    op.create_index("ix_leads_owner_agent", "leads", ["owner_agent"])


def downgrade() -> None:
    op.drop_index("ix_leads_owner_agent", table_name="leads")
    op.drop_column("leads", "created_by_user_id")
    op.drop_column("leads", "owner_agent")

    op.drop_index("ix_payment_requests_owner_agent", table_name="payment_requests")
    op.drop_column("payment_requests", "created_by_user_id")
    op.drop_column("payment_requests", "owner_agent")

    op.drop_column("booking_passengers", "promo_discount")

    op.drop_index("ix_bookings_owner_agent", table_name="bookings")
    op.drop_column("bookings", "created_by_user_id")
    op.drop_column("bookings", "owner_agent")
    op.drop_column("bookings", "promo_discount_value")
    op.drop_column("bookings", "promo_discount_type")

    op.drop_index("ix_payment_sheets_owner_agent", table_name="payment_sheets")
    op.drop_column("payment_sheets", "created_by_user_id")
    op.drop_column("payment_sheets", "owner_agent")
