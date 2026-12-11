"""Add Employee Hub tables (attendance_logs, payslips, hr_policies) and leave balance fields

Revision ID: 008_employee_hub
Revises: 007_finance_tracking
Create Date: 2026-12-11 21:48:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "008_employee_hub"
down_revision: Union[str, None] = "007_finance_tracking"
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

    _add_col_if_missing("employees", sa.Column("username", sa.String(length=80), nullable=True))
    _add_col_if_missing("employees", sa.Column("leave_total_credits", sa.Float(), nullable=False, server_default="10"))
    _add_col_if_missing("employees", sa.Column("leave_used_days", sa.Float(), nullable=False, server_default="0"))

    _add_col_if_missing("leave_requests", sa.Column("start_date", sa.String(length=30), nullable=False, server_default=""))
    _add_col_if_missing("leave_requests", sa.Column("end_date", sa.String(length=30), nullable=False, server_default=""))
    _add_col_if_missing("leave_requests", sa.Column("days_requested", sa.Float(), nullable=False, server_default="1"))
    _add_col_if_missing("leave_requests", sa.Column("submitted_on", sa.String(length=30), nullable=False, server_default=""))

    if not insp.has_table("attendance_logs"):
        op.create_table(
            "attendance_logs",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("emp_id", sa.String(length=32), nullable=False),
            sa.Column("work_date", sa.String(length=20), nullable=False),
            sa.Column("time_in", sa.String(length=30), nullable=False, server_default=""),
            sa.Column("time_out", sa.String(length=30), nullable=False, server_default=""),
            sa.Column("status", sa.String(length=40), nullable=False, server_default="Present"),
            sa.Column("notes", sa.String(length=200), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(["emp_id"], ["employees.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_attendance_logs_emp_id", "attendance_logs", ["emp_id"])

    if not insp.has_table("payslips"):
        op.create_table(
            "payslips",
            sa.Column("id", sa.String(length=48), nullable=False),
            sa.Column("emp_id", sa.String(length=32), nullable=False),
            sa.Column("emp_name", sa.String(length=150), nullable=False),
            sa.Column("position", sa.String(length=120), nullable=False, server_default=""),
            sa.Column("dept", sa.String(length=80), nullable=False, server_default=""),
            sa.Column("year", sa.Integer(), nullable=False, server_default="2026"),
            sa.Column("month_num", sa.Integer(), nullable=False),
            sa.Column("month_name", sa.String(length=20), nullable=False),
            sa.Column("cutoff_number", sa.Integer(), nullable=False),
            sa.Column("cutoff_label", sa.String(length=60), nullable=False),
            sa.Column("pay_date", sa.String(length=30), nullable=False),
            sa.Column("basic_salary_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("overtime_allowances_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("sss_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("philhealth_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("pagibig_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("withholding_tax_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("net_pay_php", sa.Float(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="Paid"),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(["emp_id"], ["employees.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_payslips_emp_id", "payslips", ["emp_id"])

    if not insp.has_table("hr_policies"):
        op.create_table(
            "hr_policies",
            sa.Column("id", sa.String(length=32), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("category", sa.String(length=50), nullable=False, server_default="Company Policy"),
            sa.Column("summary", sa.String(length=400), nullable=False, server_default=""),
            sa.Column("content", sa.Text(), nullable=False, server_default=""),
            sa.Column("published_by", sa.String(length=120), nullable=False, server_default="HR & Admin"),
            sa.Column("published_date", sa.String(length=30), nullable=False, server_default=""),
            sa.Column("attachment_url", sa.String(length=500), nullable=True),
            sa.Column("attachment_name", sa.String(length=200), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
            sa.PrimaryKeyConstraint("id"),
        )


def downgrade() -> None:
    op.drop_table("hr_policies")
    op.drop_index("ix_payslips_emp_id", table_name="payslips")
    op.drop_table("payslips")
    op.drop_index("ix_attendance_logs_emp_id", table_name="attendance_logs")
    op.drop_table("attendance_logs")
    op.drop_column("leave_requests", "submitted_on")
    op.drop_column("leave_requests", "days_requested")
    op.drop_column("leave_requests", "end_date")
    op.drop_column("leave_requests", "start_date")
    op.drop_column("employees", "leave_used_days")
    op.drop_column("employees", "leave_total_credits")
    op.drop_column("employees", "username")
