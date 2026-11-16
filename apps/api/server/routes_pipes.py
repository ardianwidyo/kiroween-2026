"""HTTP routes for pipes: list, get, run (and validate)."""

import asyncio
import json
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, model_validator
from pydantic import ValidationError as PydanticValidationError

from engine.results import run_result_to_json
from engine.runner import run_pipe
from engine.schema_models import Pipe
from engine.validate import issue_to_json, validate_pipe
from server.errors import ApiError
from server.examples import summarize
from server.limits import READ_LIMIT, RUN_LIMIT, VALIDATE_LIMIT, limiter
from sources import SOURCES

router = APIRouter(prefix="/api/pipes", tags=["pipes"])


def get_now() -> datetime:
    """The run's start time. A dependency so that tests can fix it."""
    return datetime.now(UTC)


class RunRequest(BaseModel):
    """Run either an inline pipe or an example by id (exactly one)."""

    pipe: dict[str, Any] | None = None
    pipeId: str | None = None

    @model_validator(mode="after")
    def exactly_one(self) -> "RunRequest":
        if (self.pipe is None) == (self.pipeId is None):
            raise ValueError("give exactly one of 'pipe' or 'pipeId'")
        return self


def _not_found(pipe_id: str) -> ApiError:
    return ApiError(404, "not_found", f"No pipe named '{pipe_id}' haunts this place.")


async def _issues(document: Any) -> list[dict[str, Any]]:
    """Validate in a worker thread: schema checks on a large document are CPU-bound."""
    found = await asyncio.to_thread(validate_pipe, document)
    return [issue_to_json(issue) for issue in found]


def _invalid_pipe(issues: list[dict[str, Any]]) -> ApiError:
    return ApiError(
        422,
        "invalid_pipe",
        "This pipe is cursed: it cannot run until the problems below are fixed.",
        {"issues": issues},
    )


@router.get("")
@limiter.limit(READ_LIMIT)
async def list_pipes(request: Request) -> dict[str, Any]:
    pipes = [summarize(doc) for doc in request.app.state.examples.values()]
    return {"pipes": sorted(pipes, key=lambda p: p["name"])}


@router.get("/{pipe_id}")
@limiter.limit(READ_LIMIT)
async def get_pipe(request: Request, pipe_id: str) -> dict[str, Any]:
    document = request.app.state.examples.get(pipe_id)
    if document is None:
        raise _not_found(pipe_id)
    return document  # type: ignore[no-any-return]


@router.post("/run")
@limiter.limit(RUN_LIMIT)
async def run(
    request: Request, body: RunRequest, now: datetime = Depends(get_now)
) -> dict[str, Any]:
    if body.pipeId is not None:
        document = request.app.state.examples.get(body.pipeId)
        if document is None:
            raise _not_found(body.pipeId)
    else:
        document = body.pipe or {}

    issues = await _issues(document)
    if issues:
        raise _invalid_pipe(issues)
    try:
        pipe = Pipe.model_validate(document)
    except PydanticValidationError as exc:
        raise _invalid_pipe([{"code": "schema", "message": "This pipe could not be read"}]) from exc
    result = await run_pipe(pipe, sources=SOURCES, context=request.app.state.fetch_context, now=now)
    return run_result_to_json(result)


@router.post("/validate")
@limiter.limit(VALIDATE_LIMIT)
async def validate(request: Request) -> dict[str, Any]:
    """Check a pipe document without running it. Problems are a 200, not an error."""
    try:
        document = json.loads(await request.body())
    except (ValueError, RecursionError) as exc:
        raise ApiError(400, "bad_request", "That request was not valid JSON.") from exc
    issues = await _issues(document)
    return {"valid": not issues, "issues": issues}
