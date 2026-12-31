"""Count each user's requests on the shared Groq key for the current day.

Revision ID: 20261231_08
Revises: 20261230_07
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "20261231_08"
down_revision: str | None = "20261230_07"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "free_use",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("requests", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("free_use")
