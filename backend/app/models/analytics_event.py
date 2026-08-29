import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AnalyticsEvent(Base):
    """One thing a visitor did, for the funnel on the admin dashboard.

    Deliberately thin. It records *that* an interaction happened, against a
    template and a visitor, and nothing about the person: no names, no typed
    content, no IP. `anon_id` is a random id the browser keeps so a visitor who
    never signs in can still be counted once rather than once per event;
    `user_id` is filled in as well when there is a session, so the same person
    is not counted twice after they log in.

    Rows are append-only and read only in aggregate. Funnel questions are asked
    as "how many distinct visitors reached step X for template T", so sending
    the same event twice costs a row but never distorts a count.
    """

    __tablename__ = "analytics_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # See EVENTS in app/api/analytics.py for the vocabulary and what each means.
    event: Mapped[str] = mapped_column(String(40), nullable=False)

    template_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("templates.id", ondelete="CASCADE"), nullable=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    anon_id: Mapped[str] = mapped_column(String(64), nullable=False)

    # Seconds watched for preview_10s / preview_complete; unused elsewhere.
    value: Mapped[float | None] = mapped_column(Float, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    __table_args__ = (
        # The funnel query filters by event and date, then groups by template.
        Index("ix_analytics_events_event_created", "event", "created_at"),
        Index("ix_analytics_events_template", "template_id"),
    )
