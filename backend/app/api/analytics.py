"""Collecting the funnel.

What this deliberately does **not** store: anything the customer typed, their
name, their IP, or any other identifier that would make a row personal. An
event is a verb, a template, a timestamp and a visitor token — enough to answer
"how many people got this far, on which design", which is the question the
dashboard exists to answer.

`anon_id` is a random id the browser keeps so one visitor is counted once
rather than once per click. When there is a session, `user_id` is recorded too,
and the funnel counts a visitor by user id where it has one — otherwise the
same person browsing signed-out and then signing in would count twice.

Ingest is public because most of the funnel happens before anyone has an
account, which is exactly the part worth measuring. It is bounded instead: a
fixed event vocabulary, a batch cap, and a body that carries no free text.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies import get_db, get_optional_user
from app.models.analytics_event import AnalyticsEvent
from app.models.user import User

router = APIRouter()

MAX_BATCH = 40

# The funnel, in order. Anything not in this set is dropped rather than stored,
# so a stale or hand-crafted client cannot invent event names.
EVENTS: set[str] = {
    # discovery
    "landing_view",        # opened the home page
    "gallery_view",        # opened the gallery
    "template_click",      # tapped a design in the gallery or on the landing rail
    # the studio
    "template_open",       # the design opened for customising
    "preview_play",        # pressed play at least once
    "preview_10s",         # watched 10s or more of it, in total
    "preview_complete",    # reached the end
    "edit_started",        # typed into any line
    "fields_complete",     # every tag on the design has a value
    "music_added",         # brought their own track
    "share_clicked",       # sent it to family for approval
    # intent to buy
    "checkout_opened",     # pressed the order button
    "payment_started",     # a Razorpay order was created
    "payment_paid",        # payment verified
}


class EventIn(BaseModel):
    event: str
    template_id: uuid.UUID | None = None
    value: float | None = None


class EventBatch(BaseModel):
    anon_id: str = Field(min_length=8, max_length=64)
    events: list[EventIn] = Field(default_factory=list)


@router.post("/", status_code=204)
async def collect(
    body: EventBatch,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_user),
):
    if len(body.events) > MAX_BATCH:
        raise HTTPException(status_code=413, detail="Too many events in one batch")

    rows = [
        AnalyticsEvent(
            event=e.event,
            template_id=e.template_id,
            user_id=user.id if user else None,
            anon_id=body.anon_id,
            value=e.value,
        )
        for e in body.events
        if e.event in EVENTS
    ]
    if rows:
        db.add_all(rows)
        await db.commit()
    return None
