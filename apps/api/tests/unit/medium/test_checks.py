"""Combined answer check: envelope + engine rules + address rule + description (FR-008)."""

from __future__ import annotations

import json
from pathlib import Path

from medium.catalog import CatalogEntry
from medium.checks import check_answer
from medium.envelope import DeclineAnswer, PipeAnswer

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "medium"
REQUEST = "Merge Hacker News and arXiv AI, only AI items, newest first, top 10."
CATALOG = tuple(
    CatalogEntry(url=url, kind="feed", topic="t", terms="t")
    for url in ("https://hnrss.org/frontpage", "https://rss.arxiv.org/atom/cs.AI")
)


def _text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _codes(name: str) -> set[str]:
    return {problem.code for problem in check_answer(_text(name), REQUEST, CATALOG).problems}


def test_a_valid_answer_has_no_problems() -> None:
    result = check_answer(_text("valid_answer.json"), REQUEST, CATALOG)

    assert result.problems == ()
    assert isinstance(result.answer, PipeAnswer)


def test_a_decline_is_accepted() -> None:
    result = check_answer(_text("decline.json"), REQUEST, CATALOG)

    assert result.problems == ()
    assert isinstance(result.answer, DeclineAnswer)


def test_a_loop_is_reported() -> None:
    result = check_answer(_text("invalid_cycle.json"), REQUEST, CATALOG)

    assert result.answer is None
    assert result.problems
    assert any("loop" in p.message.lower() or "cycle" in p.code for p in result.problems)


def test_two_outputs_are_reported() -> None:
    assert _codes("invalid_two_outputs.json")


def test_an_address_outside_request_and_catalog_is_reported() -> None:
    assert "unknown_address" in _codes("unknown_address.json")


def test_a_request_address_is_allowed() -> None:
    request = "Use https://example.org/made-up-feed.xml and Hacker News"

    result = check_answer(_text("unknown_address.json"), request, CATALOG)

    assert result.problems == ()


def test_unreadable_text_is_one_problem() -> None:
    for name in ("not_json.txt", "truncated.txt"):
        problems = check_answer(_text(name), REQUEST, CATALOG).problems
        assert [p.code for p in problems] == ["unreadable_answer"]


def test_an_empty_name_or_description_is_reported() -> None:
    document = json.loads(_text("valid_answer.json"))
    document["pipe"]["description"] = "   "

    problems = check_answer(json.dumps(document), REQUEST, CATALOG).problems

    assert [(p.code, p.path) for p in problems] == [("missing_description", "description")]

    document["pipe"]["description"] = "Fine."
    document["pipe"]["name"] = "  "

    problems = check_answer(json.dumps(document), REQUEST, CATALOG).problems

    assert [(p.code, p.path) for p in problems] == [("missing_description", "name")]


def test_the_address_and_description_checks_wait_for_a_schema_valid_pipe() -> None:
    document = json.loads(_text("unknown_address.json"))
    document["pipe"]["nodes"][0]["type"] = "source.telepathy"

    codes = {p.code for p in check_answer(json.dumps(document), REQUEST, CATALOG).problems}

    assert codes == {"schema"}
