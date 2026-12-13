"""Add operator-issued private beta invitations.

Revision ID: 20261213_05
Revises: 20261211_04
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "20261213_05"
down_revision: str | None = "20261211_04"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "beta_invitations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("code_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("used_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_beta_invitations_email", "beta_invitations", ["email"])


def downgrade() -> None:
    op.drop_index("ix_beta_invitations_email", table_name="beta_invitations")
    op.drop_table("beta_invitations")
