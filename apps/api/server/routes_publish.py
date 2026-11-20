"""HTTP routes for publishing a pipe (spec 004)."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from publish.service import PipeTooLarge, PublishRefused
from publish.setup import PublishDeps
from publish.store import DuplicateId, StoreUnavailable
from server.errors import ApiError, store_unavailable
from server.limits import PUBLISH_LIMIT, limiter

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


def iso_utc(moment: Any) -> str:
    return str(moment.isoformat().replace("+00:00", "Z"))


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
