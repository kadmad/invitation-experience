"""Shared previews.

The studio holds a customer's work client-side until they pay — guest drafts in
localStorage, account drafts per user — so nothing of it reaches the person they
send a link to. This router is the exception: a small public row holding just
what has to be watched, written by the sender and read by anyone with the link.

Two decisions worth keeping:

* **The id is the read capability, the token is the write capability.** Reading
  needs only the link, which is the whole point of sharing one. Writing needs
  `edit_token`, returned once at creation and kept by the sender's browser —
  without it, anyone the link was forwarded to could rewrite the invitation
  under the sender's own URL.
* **Audio is uploaded against a share, not against an account.** The customer
  who most needs to send a preview for approval is exactly the one who has not
  signed up yet, so requiring a login here would defeat the feature. The upload
  is bounded instead: one track per share, size- and duration-checked, and
  replacing it overwrites the previous key.
"""

import json
import os
import secrets
import subprocess
import tempfile
import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies import get_db
from app.models.preview_share import PreviewShare
from app.models.template import Template
from app.services.storage_service import storage_service

router = APIRouter()

# A share carries a handful of names and dates. These bounds are far above any
# real invitation and exist so a scripted client cannot use the table as
# free-form storage.
MAX_FIELDS = 60
MAX_VALUE_LEN = 300
MAX_MUSIC_BYTES = 20 * 1024 * 1024


class ShareBody(BaseModel):
    template_id: uuid.UUID
    field_values: dict[str, str] = Field(default_factory=dict)
    block_overrides: dict[str, str] | None = None
    editor_mode: str | None = None
    music_start_seconds: float = 0


class ShareUpdateBody(BaseModel):
    field_values: dict[str, str] = Field(default_factory=dict)
    block_overrides: dict[str, str] | None = None
    editor_mode: str | None = None
    music_start_seconds: float = 0


class ShareCreated(BaseModel):
    id: uuid.UUID
    edit_token: str


class SharePublic(BaseModel):
    id: uuid.UUID
    template_id: uuid.UUID
    template_slug: str
    field_values: dict
    block_overrides: dict | None
    editor_mode: str | None
    music_url: str | None
    music_start_seconds: float


def _clean(values: dict[str, str] | None) -> dict[str, str] | None:
    if not values:
        return None
    out: dict[str, str] = {}
    for key, value in list(values.items())[:MAX_FIELDS]:
        if isinstance(value, str):
            out[str(key)[:120]] = value[:MAX_VALUE_LEN]
    return out or None


async def _load_for_write(share_id: uuid.UUID, token: str, db: AsyncSession) -> PreviewShare:
    result = await db.execute(select(PreviewShare).where(PreviewShare.id == share_id))
    share = result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")
    # compare_digest so a wrong token cannot be narrowed down by timing.
    if not token or not secrets.compare_digest(token, share.edit_token):
        raise HTTPException(status_code=403, detail="Not allowed to change this share")
    return share


@router.post("/", response_model=ShareCreated)
async def create_share(body: ShareBody, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Template).where(Template.id == body.template_id))
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Template not found")

    share = PreviewShare(
        template_id=body.template_id,
        edit_token=secrets.token_urlsafe(32),
        field_values=_clean(body.field_values) or {},
        block_overrides=_clean(body.block_overrides),
        editor_mode=body.editor_mode,
        music_start_seconds=max(0.0, body.music_start_seconds),
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return ShareCreated(id=share.id, edit_token=share.edit_token)


@router.put("/{share_id}", status_code=204)
async def update_share(
    share_id: uuid.UUID,
    body: ShareUpdateBody,
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """Rewrite a share in place, so the link the sender already sent shows what
    they have since typed rather than a snapshot from when they shared it."""
    share = await _load_for_write(share_id, token, db)
    share.field_values = _clean(body.field_values) or {}
    share.block_overrides = _clean(body.block_overrides)
    share.editor_mode = body.editor_mode
    share.music_start_seconds = max(0.0, body.music_start_seconds)
    await db.commit()
    return None


@router.post("/{share_id}/music")
async def upload_share_music(
    share_id: uuid.UUID,
    token: str,
    file: UploadFile,
    db: AsyncSession = Depends(get_db),
):
    """The customer's own track, so the preview plays the invitation the way
    they hear it. Deliberately open to guests — see the module docstring."""
    share = await _load_for_write(share_id, token, db)

    data = await file.read()
    if len(data) > MAX_MUSIC_BYTES:
        raise HTTPException(status_code=413, detail="That audio file is too large")

    ext = os.path.splitext(file.filename or "")[1] or ".mp3"
    with tempfile.NamedTemporaryFile(suffix=ext) as tmp_audio:
        tmp_audio.write(data)
        tmp_audio.flush()
        probe = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", tmp_audio.name],
            capture_output=True,
            text=True,
        )
        try:
            duration = float(json.loads(probe.stdout).get("format", {}).get("duration", 0))
        except (ValueError, json.JSONDecodeError):
            duration = 0
    if duration <= 0:
        raise HTTPException(status_code=400, detail="Couldn't read that audio file")

    key = f"share_music/{share.id}/{uuid.uuid4()}{ext}"
    storage_service.upload(key, data, content_type=file.content_type or "audio/mpeg")
    share.music_key = key
    await db.commit()
    return {"music_key": key, "duration_seconds": duration}


@router.delete("/{share_id}/music", status_code=204)
async def clear_share_music(share_id: uuid.UUID, token: str, db: AsyncSession = Depends(get_db)):
    share = await _load_for_write(share_id, token, db)
    share.music_key = None
    share.music_start_seconds = 0
    await db.commit()
    return None


@router.get("/{share_id}", response_model=SharePublic)
async def read_share(share_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Public on purpose: holding the link is the whole permission. Nothing
    about the sender's account is returned — only what goes on the video."""
    result = await db.execute(select(PreviewShare).where(PreviewShare.id == share_id))
    share = result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="Share not found")

    template = (
        await db.execute(select(Template).where(Template.id == share.template_id))
    ).scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    return SharePublic(
        id=share.id,
        template_id=share.template_id,
        template_slug=template.slug,
        field_values=share.field_values or {},
        block_overrides=share.block_overrides,
        editor_mode=share.editor_mode,
        music_url=storage_service.presigned_url(share.music_key) if share.music_key else None,
        music_start_seconds=share.music_start_seconds or 0,
    )
