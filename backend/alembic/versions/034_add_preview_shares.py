"""Add preview_shares — a shared, live-updating preview of a customer's invitation

Revision ID: 034
Revises: 033
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "034"
down_revision: Union[str, None] = "033"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "preview_shares",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "template_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("templates.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("edit_token", sa.String(length=64), nullable=False),
        sa.Column("field_values", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("block_overrides", postgresql.JSONB(), nullable=True),
        sa.Column("editor_mode", sa.String(length=20), nullable=True),
        sa.Column("music_key", sa.String(length=500), nullable=True),
        sa.Column("music_start_seconds", sa.Float(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("ix_preview_shares_template_id", "preview_shares", ["template_id"])


def downgrade() -> None:
    op.drop_index("ix_preview_shares_template_id", table_name="preview_shares")
    op.drop_table("preview_shares")
