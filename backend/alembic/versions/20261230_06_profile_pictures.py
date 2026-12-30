"""Store one small profile picture per user.

Revision ID: 20261230_06
Revises: 20261213_05
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "20261230_06"
down_revision: str | None = "20261213_05"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "profile_pictures",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("image", sa.LargeBinary(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("length(image) BETWEEN 1 AND 102400", name="ck_profile_picture_size"),
    )


def downgrade() -> None:
    op.drop_table("profile_pictures")
