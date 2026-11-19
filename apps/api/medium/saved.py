"""Saved answers: a pre-built pipe for each example request (FR-022a).

They are checked exactly like an AI answer, at startup, so a schema change that breaks
one stops the build or the server instead of failing on camera.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from medium.catalog import CatalogEntry
from medium.checks import check_answer
from medium.envelope import PipeAnswer

DEFAULT_SAVED_PATH: Final = Path(__file__).resolve().parent / "data" / "seance-examples.json"
MAX_REQUEST_LENGTH: Final = 1000


class SavedAnswerLoadError(RuntimeError):
    """An example file is missing, unreadable, or one of its answers fails the checks."""


@dataclass(frozen=True)
class SavedAnswer:
    id: str
    request: str
    answer: PipeAnswer


def _load_entry(raw: Any, catalog: Sequence[CatalogEntry]) -> SavedAnswer:
    if not isinstance(raw, dict):
        raise SavedAnswerLoadError("Each example must be an object")
    entry_id, request = raw.get("id"), raw.get("request")
    if not isinstance(entry_id, str) or not isinstance(request, str):
        raise SavedAnswerLoadError("Each example needs a text id and request")
    if not 1 <= len(request) <= MAX_REQUEST_LENGTH:
        raise SavedAnswerLoadError(f"Example '{entry_id}': request must be 1-1000 characters")
    result = check_answer(json.dumps(raw.get("answer")), request, catalog)
    if not isinstance(result.answer, PipeAnswer):
        details = "; ".join(problem.message for problem in result.problems) or "it is not a pipe"
        raise SavedAnswerLoadError(f"Example '{entry_id}' has a bad saved answer: {details}")
    return SavedAnswer(id=entry_id, request=request, answer=result.answer)


def load_saved_answers(
    path: Path | None = None, catalog: Sequence[CatalogEntry] = ()
) -> tuple[SavedAnswer, ...]:
    path = path or DEFAULT_SAVED_PATH
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise SavedAnswerLoadError(f"Cannot read the example requests {path.name}: {exc}") from exc
    if not isinstance(raw, list):
        raise SavedAnswerLoadError("The example requests must be a list")
    saved = tuple(_load_entry(item, catalog) for item in raw)
    ids = [entry.id for entry in saved]
    if len(set(ids)) != len(ids):
        raise SavedAnswerLoadError("Example ids must be unique")
    return saved


def match_saved(
    saved: Sequence[SavedAnswer], request: str, example_id: str | None
) -> SavedAnswer | None:
    """The saved answer for an *unchanged* example request, otherwise ``None``."""
    if example_id is None:
        return None
    return next(
        (s for s in saved if s.id == example_id and s.request.strip() == request.strip()), None
    )
