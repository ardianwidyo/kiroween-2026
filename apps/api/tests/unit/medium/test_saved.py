"""Saved answers: pre-built pipes for the example requests (FR-022a)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from medium.catalog import load_catalog
from medium.saved import SavedAnswerLoadError, load_saved_answers, match_saved

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def test_every_shipped_answer_passes_the_checks_against_its_own_request() -> None:
    catalog = load_catalog()

    saved = load_saved_answers(catalog=catalog)  # raises if any answer fails

    assert saved


def test_ids_are_unique_slugs_and_requests_fit() -> None:
    saved = load_saved_answers(catalog=load_catalog())

    assert 3 <= len(saved) <= 5
    assert len({s.id for s in saved}) == len(saved)
    for entry in saved:
        assert SLUG.match(entry.id)
        assert 1 <= len(entry.request) <= 1000


def test_the_demo_request_is_among_the_examples() -> None:
    saved = load_saved_answers(catalog=load_catalog())

    assert any("Hacker News" in s.request and "top 10" in s.request for s in saved)


def _write(tmp_path: Path, entries: list[dict[str, Any]]) -> Path:
    path = tmp_path / "examples.json"
    path.write_text(json.dumps(entries), encoding="utf-8")
    return path


def test_a_broken_answer_stops_loading(tmp_path: Path) -> None:
    good = json.loads(
        (
            Path(__file__).resolve().parents[2] / "fixtures" / "medium" / "invalid_cycle.json"
        ).read_text(encoding="utf-8")
    )
    path = _write(tmp_path, [{"id": "bad", "request": "x", "answer": good}] * 1)

    with pytest.raises(SavedAnswerLoadError, match="bad"):
        load_saved_answers(path, load_catalog())


def test_matches_only_an_unchanged_example() -> None:
    saved = load_saved_answers(catalog=load_catalog())
    first = saved[0]

    assert match_saved(saved, first.request, first.id) == first
    assert match_saved(saved, f"  {first.request}\n", first.id) == first
    assert match_saved(saved, first.request + " edited", first.id) is None
    assert match_saved(saved, first.request, "unknown-id") is None
    assert match_saved(saved, first.request, None) is None
