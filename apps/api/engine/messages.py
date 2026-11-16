"""Plain-English node errors. Pure: no I/O.

Messages name the node and say what went wrong, never how (no stack traces, no paths).
"""

from __future__ import annotations

from engine.errors import SourceError
from engine.results import NodeError


def from_source_error(name: str, error: SourceError) -> NodeError:
    return NodeError(code=error.code, message=f"Source '{name}' {error.message}", hint=error.hint)


def source_timeout(name: str) -> NodeError:
    return NodeError(
        code="timeout",
        message=f"Source '{name}' took too long to respond",
        hint="Try again, or pick a faster source.",
    )


def source_unexpected(name: str) -> NodeError:
    return NodeError(
        code="internal",
        message=f"Source '{name}' ran into a problem",
        hint="Try running the pipe again.",
    )


def step_unexpected(name: str) -> NodeError:
    return NodeError(
        code="internal",
        message=f"Step '{name}' could not run",
        hint="Check this step's settings, then run the pipe again.",
    )
