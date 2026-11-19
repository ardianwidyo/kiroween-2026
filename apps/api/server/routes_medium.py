"""HTTP routes for the séance medium: summon a pipe from a plain-English request."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from medium.service import (
    DeclinedOutcome,
    FailedOutcome,
    MediumError,
    PipeOutcome,
    SummonDeps,
    SummonOutcome,
    summon,
    unavailable_reason,
)
from server.errors import ApiError
from server.limits import STATUS_LIMIT, SUMMON_LIMIT, limiter

router = APIRouter(prefix="/api/medium", tags=["medium"])

MAX_REQUEST_LENGTH = 1000
_AWAY = "The example séances still work."
_UNAVAILABLE = {
    "not_configured": f"The medium is away tonight. {_AWAY}",
    "resting": f"The medium is resting until tomorrow. {_AWAY}",
    "unreachable": f"The medium lost its way to the other side. {_AWAY}",
}


class SummonRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request: str
    exampleId: str | None = Field(default=None, max_length=64)

    @field_validator("request")
    @classmethod
    def trimmed_and_bounded(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= MAX_REQUEST_LENGTH:
            raise ValueError(f"request must be 1-{MAX_REQUEST_LENGTH} characters")
        return value


def _body(outcome: SummonOutcome) -> dict[str, Any]:
    if isinstance(outcome, PipeOutcome):
        return {
            "outcome": "pipe",
            "pipe": outcome.pipe,
            "name": outcome.name,
            "description": outcome.description,
            "sources": outcome.sources,
            "leftOut": list(outcome.left_out),
            "attempts": outcome.attempts,
            "savedAnswer": outcome.saved_answer,
        }
    if isinstance(outcome, DeclinedOutcome):
        return {"outcome": "declined", "reason": outcome.reason, "attempts": outcome.attempts}
    assert isinstance(outcome, FailedOutcome)
    return {
        "outcome": "failed",
        "kind": outcome.kind,
        "message": outcome.message,
        "attempts": outcome.attempts,
    }


def _api_error(exc: MediumError) -> ApiError:
    if exc.kind == "timeout":
        return ApiError(504, "medium_timeout", "The medium fell silent. Try again.")
    if exc.kind == "unavailable":
        reason = exc.reason or "not_configured"
        message = _UNAVAILABLE.get(reason, _UNAVAILABLE["not_configured"])
        return ApiError(503, "medium_unavailable", message, {"reason": reason})
    return ApiError(502, "medium_error", "The medium lost the connection to the other side.")


@router.post("/summon")
@limiter.limit(SUMMON_LIMIT)
async def summon_route(request: Request, body: SummonRequest) -> dict[str, Any]:
    deps: SummonDeps = request.app.state.medium
    try:
        outcome = await summon(body.request, body.exampleId, deps)
    except MediumError as exc:
        raise _api_error(exc) from None
    return _body(outcome)


@router.get("/status")
@limiter.limit(STATUS_LIMIT)
async def status_route(request: Request) -> dict[str, Any]:
    deps: SummonDeps = request.app.state.medium
    reason = unavailable_reason(deps)
    return {
        "available": reason is None,
        "reason": reason,
        "provider": deps.provider.name if deps.provider else "none",
        "maxRequestLength": MAX_REQUEST_LENGTH,
        "examples": [{"id": entry.id, "request": entry.request} for entry in deps.saved],
    }
