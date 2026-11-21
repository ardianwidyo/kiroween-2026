"""The two public feeds of a published pipe: ``/p/{id}.json`` and ``/p/{id}.rss``."""

from __future__ import annotations

import logging
import time
from typing import Final

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse

from publish.json_feed import build_json_feed
from publish.rss import render_rss
from publish.snapshot import Snapshot
from publish.store import PublishedRecord, StoreUnavailable
from server.errors import (
    FEED_UNAVAILABLE_MESSAGE,
    PIPE_GONE_MESSAGE,
    error_response,
    store_unavailable,
)
from server.limits import FEED_LIMIT, limiter
from server.routes_publish import deps_of, links_for, loggable

logger = logging.getLogger("phantom_pipes")

router = APIRouter(tags=["feeds"])

RETRY_AFTER_SECONDS: Final = 120
RSS_TYPE: Final = "application/rss+xml; charset=utf-8"
JSON_TYPE: Final = "application/json; charset=utf-8"


def _gone() -> Response:
    """One answer for an id that never existed, is malformed, was unpublished or expired."""
    return error_response(404, "pipe_gone", PIPE_GONE_MESSAGE)


def _unavailable() -> Response:
    response = error_response(503, "feed_unavailable", FEED_UNAVAILABLE_MESSAGE)
    response.headers["Retry-After"] = str(RETRY_AFTER_SECONDS)
    return response


async def _read(request: Request, pipe_id: str) -> tuple[PublishedRecord, Snapshot] | Response:
    """The pipe and its shared snapshot, or the answer to give instead."""
    service = deps_of(request).service
    record = await service.open(pipe_id)
    if record is None:
        return _gone()
    snapshot = await service.snapshot_of(record)
    if snapshot.all_sources_failed:
        return _unavailable()
    return record, snapshot


def _log(kind: str, pipe_id: str, outcome: str, started: float) -> None:
    millis = round((time.monotonic() - started) * 1000)
    logger.info("feed %s id=%s outcome=%s ms=%d", kind, loggable(pipe_id), outcome, millis)


async def _serve(request: Request, pipe_id: str, kind: str) -> Response:
    started = time.monotonic()
    try:
        found = await _read(request, pipe_id)
    except StoreUnavailable as exc:
        _log(kind, pipe_id, "store_unavailable", started)
        raise store_unavailable() from exc
    if isinstance(found, Response):
        _log(kind, pipe_id, str(found.status_code), started)
        return found

    record, snapshot = found
    name = str(record.pipe.get("name", ""))
    description = str(record.pipe.get("description", ""))
    page_url = links_for(request, pipe_id)["page"]
    _log(kind, pipe_id, "ok", started)
    if kind == "rss":
        body = render_rss(
            name=name,
            description=description,
            page_url=page_url,
            produced_at=snapshot.produced_at,
            items=snapshot.items,
            self_url=links_for(request, pipe_id)["rss"],
        )
        return Response(content=body, media_type=RSS_TYPE)
    feed = build_json_feed(
        pipe_id=pipe_id, name=name, description=description, url=page_url, snapshot=snapshot
    )
    return JSONResponse(content=feed, media_type=JSON_TYPE)


@router.get("/p/{pipe_id}.json")
@limiter.limit(FEED_LIMIT)
async def json_feed(request: Request, pipe_id: str) -> Response:
    return await _serve(request, pipe_id, "json")


@router.get("/p/{pipe_id}.rss")
@limiter.limit(FEED_LIMIT)
async def rss_feed(request: Request, pipe_id: str) -> Response:
    return await _serve(request, pipe_id, "rss")
