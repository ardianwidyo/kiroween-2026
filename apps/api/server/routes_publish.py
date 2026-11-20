"""HTTP routes for publishing a pipe (spec 004)."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from engine.item import format_utc
from publish.service import PipeTooLarge, PublishRefused
from publish.setup import PublishDeps
from publish.store import DuplicateId, PublishedRecord, StoreUnavailable
from server.errors import ApiError, pipe_gone, store_unavailable
from server.limits import PUBLISH_LIMIT, READ_LIMIT, RUN_LIMIT, limiter

logger = logging.getLogger("phantom_pipes")

router = APIRouter(prefix="/api/published", tags=["published"])

INVALID_PIPE_MESSAGE = "This pipe is cursed: it cannot run until the problems below are fixed."


class PublishRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pipe: dict[str, Any]


def deps_of(request: Request) -> PublishDeps:
    deps: PublishDeps = request.app.state.publish
    return deps


def links_for(request: Request, pipe_id: str) -> dict[str, str]:
    """The three addresses of a published pipe, on the public URL when one is configured."""
    base = deps_of(request).public_url or str(request.base_url).rstrip("/")
    return {
        "page": f"{base}/p/{pipe_id}",
        "json": f"{base}/p/{pipe_id}.json",
        "rss": f"{base}/p/{pipe_id}.rss",
    }


def iso_utc(moment: datetime) -> str:
    """Seconds precision with a ``Z``, like the feeds and the contracts."""
    return format_utc(moment)


@router.post("", status_code=201)
@limiter.limit(PUBLISH_LIMIT)
async def publish(request: Request, body: PublishRequest) -> dict[str, Any]:
    try:
        published = await deps_of(request).service.publish(body.pipe)
    except PublishRefused as exc:
        raise ApiError(422, "invalid_pipe", INVALID_PIPE_MESSAGE, {"issues": exc.issues}) from exc
    except PipeTooLarge as exc:
        raise ApiError(413, "payload_too_large", "That request is too large.") from exc
    except StoreUnavailable as exc:
        raise store_unavailable() from exc
    except DuplicateId as exc:
        logger.error("Could not find a free pipe id")
        raise store_unavailable() from exc

    logger.info("published pipe %s", published.id)
    return {
        "id": published.id,
        "manageKey": published.manage_key,
        "links": links_for(request, published.id),
        "publishedAt": iso_utc(published.created_at),
    }


async def _open(request: Request, pipe_id: str) -> PublishedRecord:
    """The published pipe, or the one 404 for an id that is unknown, malformed or gone."""
    try:
        record = await deps_of(request).service.open(pipe_id)
    except StoreUnavailable as exc:
        raise store_unavailable() from exc
    if record is None:
        raise pipe_gone()
    return record


@router.get("/{pipe_id}")
@limiter.limit(READ_LIMIT)
async def get_published(request: Request, pipe_id: str) -> dict[str, Any]:
    """The definition, for the share page and for "Open a copy". Never the manage key."""
    record = await _open(request, pipe_id)
    return {
        "id": record.id,
        "pipe": record.pipe,
        "publishedAt": iso_utc(record.created_at),
        "updatedAt": iso_utc(record.updated_at),
        "links": links_for(request, record.id),
    }


@router.post("/{pipe_id}/run")
@limiter.limit(RUN_LIMIT)
async def run_published(request: Request, pipe_id: str) -> dict[str, Any]:
    """Run for the share page: the shared snapshot. Failed sources are still a 200 here."""
    record = await _open(request, pipe_id)
    try:
        snapshot = await deps_of(request).service.snapshot_of(record)
    except StoreUnavailable as exc:
        raise store_unavailable() from exc
    age = (datetime.now(UTC) - snapshot.produced_at).total_seconds()
    return {
        "result": snapshot.result,
        "producedAt": iso_utc(snapshot.produced_at),
        "ageSeconds": max(0, int(age)),
        "truncated": snapshot.truncated,
    }
