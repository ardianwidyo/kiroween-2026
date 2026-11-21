"""HTTP routes for publishing a pipe (spec 004)."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, ConfigDict

from engine.item import format_utc
from publish.ids import is_valid_id
from publish.service import InvalidManageKey, PipeTooLarge, PublishRefused
from publish.setup import PublishDeps
from publish.store import DuplicateId, PublishedRecord, StoreUnavailable
from server.errors import ApiError, invalid_manage_key, pipe_gone, store_unavailable
from server.limits import MANAGE_LIMIT, PUBLISH_LIMIT, READ_LIMIT, RUN_LIMIT, limiter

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


def loggable(pipe_id: str) -> str:
    """An id that is safe to put in a log line: a valid id as it is, anything else as "malformed".

    The path value comes from the caller, so it could carry line breaks or be very long."""
    return pipe_id if is_valid_id(pipe_id) else "malformed"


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


def _definition(request: Request, record: PublishedRecord) -> dict[str, Any]:
    """The body of GET and of a successful PUT. Never the manage key or its digest."""
    return {
        "id": record.id,
        "pipe": record.pipe,
        "publishedAt": iso_utc(record.created_at),
        "updatedAt": iso_utc(record.updated_at),
        "links": links_for(request, record.id),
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
    return _definition(request, await _open(request, pipe_id))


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


@router.put("/{pipe_id}")
@limiter.limit(MANAGE_LIMIT)
async def update_published(
    request: Request,
    pipe_id: str,
    body: PublishRequest,
    x_manage_key: str | None = Header(default=None),
) -> dict[str, Any]:
    """Replace the pipe in place. Every key failure, and an unknown id, is the same 401."""
    try:
        record = await deps_of(request).service.update(pipe_id, x_manage_key, body.pipe)
    except InvalidManageKey as exc:
        logger.info("update refused id=%s", loggable(pipe_id))
        raise invalid_manage_key() from exc
    except PublishRefused as exc:
        raise ApiError(422, "invalid_pipe", INVALID_PIPE_MESSAGE, {"issues": exc.issues}) from exc
    except PipeTooLarge as exc:
        raise ApiError(413, "payload_too_large", "That request is too large.") from exc
    except StoreUnavailable as exc:
        raise store_unavailable() from exc
    logger.info("updated pipe %s version=%d", loggable(pipe_id), record.version)
    return _definition(request, record)


@router.delete("/{pipe_id}", status_code=204)
@limiter.limit(MANAGE_LIMIT)
async def unpublish_published(
    request: Request, pipe_id: str, x_manage_key: str | None = Header(default=None)
) -> Response:
    try:
        await deps_of(request).service.unpublish(pipe_id, x_manage_key)
    except InvalidManageKey as exc:
        logger.info("unpublish refused id=%s", loggable(pipe_id))
        raise invalid_manage_key() from exc
    except StoreUnavailable as exc:
        raise store_unavailable() from exc
    logger.info("unpublished pipe %s", loggable(pipe_id))
    return Response(status_code=204)
