"""Uniform, non-leaking error responses.

Every non-2xx body is ``{"error": {"code": ..., "message": ...}}`` in plain English.
Technical details go to the server log only.
"""

from __future__ import annotations

import logging
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("phantom_pipes")

_CODES = {
    400: "bad_request",
    404: "not_found",
    405: "method_not_allowed",
    413: "payload_too_large",
    422: "invalid_request",
    429: "rate_limited",
}
_MESSAGES = {
    400: "That request was not valid JSON.",
    404: "Nothing haunts this place.",
    405: "That method is not allowed here.",
    413: "That request is too large.",
    422: "The request is not shaped the way this endpoint expects.",
    429: "Too many requests. Wait a moment and try again.",
}


class ApiError(Exception):
    """An error with a status, a stable code, and a user-facing message."""

    def __init__(
        self, status: int, code: str, message: str, extra: dict[str, Any] | None = None
    ) -> None:
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra or {}
        super().__init__(message)


def error_response(
    status: int, code: str, message: str, extra: dict[str, Any] | None = None
) -> JSONResponse:
    body: dict[str, Any] = {"error": {"code": code, "message": message}}
    body.update(extra or {})
    return JSONResponse(status_code=status, content=body)


def _generic(status: int) -> JSONResponse:
    code = _CODES.get(status, "error")
    message = _MESSAGES.get(status, HTTPStatus(status).phrase if status in HTTPStatus else "Error")
    return error_response(status, code, message)


async def _handle_api_error(_: Request, exc: ApiError) -> JSONResponse:
    return error_response(exc.status, exc.code, exc.message, exc.extra)


async def _handle_validation(_: Request, exc: RequestValidationError) -> JSONResponse:
    is_bad_json = any(error.get("type") == "json_invalid" for error in exc.errors())
    return _generic(400 if is_bad_json else 422)


async def _handle_http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    return _generic(exc.status_code)


DEFAULT_RETRY_AFTER_SECONDS = 60


def _retry_after_seconds(exc: RateLimitExceeded) -> int:
    """Roughly when to try again: the length of the limit window (``5/minute`` -> 60)."""
    item = getattr(getattr(exc, "limit", None), "limit", None)
    try:
        return max(1, int(item.get_expiry()))  # type: ignore[union-attr]
    except (AttributeError, TypeError, ValueError):
        return DEFAULT_RETRY_AFTER_SECONDS


async def _handle_rate_limit(_: Request, exc: RateLimitExceeded) -> JSONResponse:
    seconds = _retry_after_seconds(exc)
    response = error_response(429, "rate_limited", _MESSAGES[429], {"retryAfterSeconds": seconds})
    response.headers["Retry-After"] = str(seconds)
    return response


async def _handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
    logger.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return error_response(500, "internal", "Something went wrong on our side.")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _handle_api_error)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, _handle_validation)  # type: ignore[arg-type]
    app.add_exception_handler(StarletteHTTPException, _handle_http)  # type: ignore[arg-type]
    app.add_exception_handler(RateLimitExceeded, _handle_rate_limit)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, _handle_unexpected)


PIPE_GONE_MESSAGE = "This pipe has been laid to rest."
STORE_UNAVAILABLE_MESSAGE = "The crypt is unreachable. Try again in a few minutes."
INVALID_KEY_MESSAGE = "That key does not open this pipe."
FEED_UNAVAILABLE_MESSAGE = "Every source of this pipe failed just now. Try again in a few minutes."


def pipe_gone() -> ApiError:
    """The one answer for a pipe that never existed, was unpublished, or expired."""
    return ApiError(404, "pipe_gone", PIPE_GONE_MESSAGE)


def store_unavailable() -> ApiError:
    return ApiError(503, "store_unavailable", STORE_UNAVAILABLE_MESSAGE)


def invalid_manage_key() -> ApiError:
    """Wrong key, missing key and unknown id are deliberately the same answer."""
    return ApiError(401, "invalid_manage_key", INVALID_KEY_MESSAGE)
