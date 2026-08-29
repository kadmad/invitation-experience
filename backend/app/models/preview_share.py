import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PreviewShare(Base):
    """A customer's in-progress invitation, published so someone else can watch it.

    The studio keeps everything client-side until payment — guest drafts live in
    localStorage and account drafts are per-user — so neither reaches the person
    a link is sent to. This row is the one thing that does: it is created when a
    link is first shared and rewritten as the customer keeps editing, so the
    recipient always opens the current version rather than a snapshot taken at
    the moment Share was tapped.

    Read is public: the id *is* the capability, exactly like the render preview
    links. Writing needs `edit_token`, which is returned only to whoever created
    the row — otherwise anyone the link was forwarded to could rewrite the
    invitation under the sender's link.
    """

    __tablename__ = "preview_shares"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    template_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("templates.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Secret held only by the creator; required for every write to this row.
    edit_token: Mapped[str] = mapped_column(String(64), nullable=False)

    field_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    block_overrides: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    editor_mode: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # The customer's own track, if they chose one. Uploaded against this share
    # so the preview plays the invitation as they hear it, not the stock audio.
    music_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    music_start_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
