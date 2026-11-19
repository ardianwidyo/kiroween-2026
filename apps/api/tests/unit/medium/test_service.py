"""The summon service, first-attempt path (US1). Scripted provider only."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest

from medium.catalog import load_catalog
from medium.providers.scripted import ScriptedProvider
from medium.saved import load_saved_answers
from medium.service import PipeOutcome, SummonDeps, summon

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "medium"
DEMO = "Merge tech news from Hacker News and arXiv AI, newest first, top 10."


def _text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _deps(provider: ScriptedProvider) -> SummonDeps:
    catalog = load_catalog()
    return SummonDeps(provider=provider, catalog=catalog, saved=load_saved_answers(catalog=catalog))


async def test_a_valid_first_answer_is_a_pipe_outcome() -> None:
    provider = ScriptedProvider([_text("valid_answer.json")])

    outcome = await summon(DEMO, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert outcome.attempts == 1
    assert outcome.saved_answer is False
    assert outcome.name == "AI Tech News"
    assert outcome.description.startswith("The ten newest AI stories")
    assert outcome.pipe["id"] == "ai-tech-news"
    assert len(provider.calls) == 1


async def test_sources_say_where_their_address_came_from() -> None:
    provider = ScriptedProvider([_text("valid_answer.json")])

    outcome = await summon(DEMO, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert outcome.sources == [
        {"nodeId": "hn", "origin": "catalog"},
        {"nodeId": "arxiv", "origin": "catalog"},
    ]


async def test_request_addresses_are_kept_unchanged() -> None:
    request = "Use https://example.org/made-up-feed.xml and Hacker News"
    provider = ScriptedProvider([_text("unknown_address.json")])

    outcome = await summon(request, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    origins = {s["nodeId"]: s["origin"] for s in outcome.sources}
    assert origins["hn"] == "request"
    urls = {n["config"]["url"] for n in outcome.pipe["nodes"] if n["type"].startswith("source.")}
    assert "https://example.org/made-up-feed.xml" in urls


async def test_left_out_notes_are_passed_through() -> None:
    document = json.loads(_text("valid_answer.json"))
    document["leftOut"] = ["Sending email is not something a pipe can do."]
    provider = ScriptedProvider([json.dumps(document)])

    outcome = await summon(DEMO, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert outcome.left_out == ("Sending email is not something a pipe can do.",)


async def test_the_provider_is_given_the_wrapped_request() -> None:
    provider = ScriptedProvider([_text("valid_answer.json")])

    await summon(DEMO, None, _deps(provider))

    turns, timeout_s = provider.calls[0]
    assert turns == [{"role": "user", "content": f"<request>{DEMO}</request>"}]
    assert 0 < timeout_s <= 30


async def test_telemetry_records_the_outcome_but_never_the_request(
    caplog: pytest.LogCaptureFixture,
) -> None:
    provider = ScriptedProvider([_text("valid_answer.json")])
    secret_request = "Merge Hacker News and arXiv please; my-secret-marker-123"

    with caplog.at_level(logging.INFO, logger="phantom_pipes"):
        await summon(secret_request, None, _deps(provider))

    records = [r for r in caplog.records if hasattr(r, "summon")]
    assert len(records) == 1
    fields = records[0].summon
    assert set(fields) == {
        "outcome",
        "attempts",
        "duration_ms",
        "provider",
        "model",
        "saved_answer",
        "failure_kind",
    }
    assert fields["outcome"] == "success_first"
    assert fields["attempts"] == 1
    assert fields["provider"] == "scripted"
    assert "my-secret-marker-123" not in caplog.text
