"""Create user-owned glossary entries.

Revision ID: 20261121_03
Revises: 20261115_02
"""

from collections.abc import Sequence
from alembic import op
import sqlalchemy as sa

revision: str = "20261121_03"
down_revision: str | None = "20261115_02"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "glossary_entries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("source_term", sa.Text(), nullable=False),
        sa.Column("source_term_key", sa.String(length=480), nullable=False),
        sa.Column("preferred_translation", sa.Text(), nullable=False),
        sa.Column("source_language", sa.String(length=16), server_default="", nullable=False),
        sa.Column("target_language", sa.String(length=16), server_default="", nullable=False),
        sa.Column("case_sensitive", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("length(source_term) BETWEEN 1 AND 160", name="ck_glossary_source_length"),
        sa.CheckConstraint("length(preferred_translation) BETWEEN 1 AND 400", name="ck_glossary_translation_length"),
        sa.UniqueConstraint("user_id", "source_term_key", "source_language", "target_language", "case_sensitive", name="uq_glossary_user_term_pair"),
    )
    op.create_index("ix_glossary_user_created", "glossary_entries", ["user_id", "created_at", "id"])


def downgrade() -> None:
    op.drop_index("ix_glossary_user_created", table_name="glossary_entries")
    op.drop_table("glossary_entries")
