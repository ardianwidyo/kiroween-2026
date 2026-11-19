"""Parse what the AI returned: a pipe, a decline, or one `unreadable_answer` problem.

The envelope is flat, because constrained decoding works best on a plain object:
``{kind, pipe, leftOut, reason}``. The fields that do not belong to ``kind`` are ignored.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Final

from engine.validate import ValidationIssue

MAX_LEFT_OUT: Final = 5
MAX_LEFT_OUT_LENGTH: Final = 200
MAX_REASON_LENGTH: Final = 300
_KNOWN_KEYS: Final = frozenset({"kind", "pipe", "leftOut", "reason"})


@dataclass(frozen=True)
class PipeAnswer:
    pipe: dict[str, Any]
    left_out: tuple[str, ...]


@dataclass(frozen=True)
class DeclineAnswer:
    reason: str


def _unreadable(why: str) -> ValidationIssue:
    return ValidationIssue("unreadable_answer", f"The answer was not a usable pipe: {why}")


def _left_out(raw: Any) -> tuple[str, ...] | None:
    if raw is None:
        return ()
    if not isinstance(raw, list) or len(raw) > MAX_LEFT_OUT:
        return None
    notes = [note for note in raw if isinstance(note, str) and len(note) <= MAX_LEFT_OUT_LENGTH]
    return tuple(notes) if len(notes) == len(raw) else None


def parse_answer(text: str) -> PipeAnswer | DeclineAnswer | ValidationIssue:
    """Never raises: any parse or shape problem becomes one ValidationIssue."""
    try:
        document = json.loads(text)
    except (ValueError, RecursionError):
        return _unreadable("it was not valid JSON")
    if not isinstance(document, dict):
        return _unreadable("it was not a JSON object")
    if not set(document) <= _KNOWN_KEYS:
        return _unreadable("it had unexpected fields")

    kind = document.get("kind")
    if kind == "decline":
        reason = document.get("reason")
        if isinstance(reason, str) and 1 <= len(reason) <= MAX_REASON_LENGTH:
            return DeclineAnswer(reason)
        return _unreadable("a decline needs a short reason")
    if kind == "pipe":
        pipe = document.get("pipe")
        notes = _left_out(document.get("leftOut"))
        if not isinstance(pipe, dict):
            return _unreadable("it had no pipe")
        if notes is None:
            return _unreadable("leftOut must be at most 5 short notes")
        return PipeAnswer(pipe=pipe, left_out=notes)
    return _unreadable("kind must be 'pipe' or 'decline'")
