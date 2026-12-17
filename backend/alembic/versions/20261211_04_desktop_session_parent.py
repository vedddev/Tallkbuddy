"""Link new native desktop sessions to their authorizing browser session.

Revision ID: 20261211_04
Revises: 20261121_03
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "20261211_04"
down_revision: str | None = "20261121_03"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("user_sessions", sa.Column("parent_session_id", sa.Uuid(), nullable=True))
    op.create_foreign_key("fk_user_sessions_parent_session_id", "user_sessions", "user_sessions",
                          ["parent_session_id"], ["id"], ondelete="CASCADE")
    op.create_index("ix_user_sessions_parent_session_id", "user_sessions", ["parent_session_id"])


def downgrade() -> None:
    op.drop_index("ix_user_sessions_parent_session_id", table_name="user_sessions")
    op.drop_constraint("fk_user_sessions_parent_session_id", "user_sessions", type_="foreignkey")
    op.drop_column("user_sessions", "parent_session_id")
