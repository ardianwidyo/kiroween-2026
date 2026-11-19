"""Properties of the medium: bounded calls, nothing invalid gets out, an exact address rule."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from hypothesis import given
from hypothesis import strategies as st

from engine.validate import validate_pipe
from medium.addresses import check_addresses, extract_urls
from medium.catalog import load_catalog
from medium.providers import ProviderError
from medium.providers.scripted import ScriptedProvider
from medium.saved import load_saved_answers
from medium.service import MediumError, PipeOutcome, SummonDeps, summon

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "medium"
CATALOG = load_catalog()
CATALOG_URLS = frozenset(entry.url for entry in CATALOG)
SAVED = load_saved_answers(catalog=CATALOG)
REQUEST = "Merge Hacker News and arXiv AI, newest first, top 10."


def _text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


STEPS: list[str | ProviderError] = [
    _text("valid_answer.json"),
    _text("invalid_cycle.json"),
    _text("invalid_two_outputs.json"),
    _text("unknown_address.json"),
    _text("decline.json"),
    _text("not_json.txt"),
    _text("truncated.txt"),
    ProviderError("timeout"),
    ProviderError("unavailable"),
    ProviderError("refused"),
    ProviderError("error"),
]
scripts = st.lists(st.sampled_from(STEPS), min_size=2, max_size=3)


def _run(script: list[str | ProviderError]) -> tuple[ScriptedProvider, Any]:
    provider = ScriptedProvider(script)
    deps = SummonDeps(provider=provider, catalog=CATALOG, saved=SAVED)
    try:
        outcome: Any = asyncio.run(summon(REQUEST, None, deps))
    except MediumError as error:
        outcome = error
    return provider, outcome


@given(script=scripts)
def test_a_summon_never_calls_the_provider_more_than_twice(
    script: list[str | ProviderError],
) -> None:
    provider, _ = _run(script)

    assert len(provider.calls) <= 2


@given(script=scripts)
def test_every_pipe_outcome_passes_the_engine_checks_and_the_address_rule(
    script: list[str | ProviderError],
) -> None:
    _, outcome = _run(script)

    if isinstance(outcome, PipeOutcome):
        assert validate_pipe(outcome.pipe) == []
        assert check_addresses(outcome.pipe, extract_urls(REQUEST), CATALOG_URLS) == []
        assert outcome.pipe["name"].strip() and outcome.pipe["description"].strip()
        assert outcome.attempts in (1, 2)


@given(script=scripts)
def test_an_invalid_pipe_never_comes_out(script: list[str | ProviderError]) -> None:
    """Only the valid fixture can produce a pipe, whatever order the answers arrive in."""
    _, outcome = _run(script)

    if isinstance(outcome, PipeOutcome):
        assert outcome.pipe["id"] == "ai-tech-news"


URLS = st.sampled_from(
    [
        "https://mine.example/feed.xml",
        "https://other.example/rss",
        "https://hnrss.org/frontpage",
        "https://rss.arxiv.org/atom/cs.AI",
        "https://made-up.example/x",
        "https://hnrss.org/frontpage?extra=1",
    ]
)


@given(
    request_urls=st.lists(URLS, max_size=3, unique=True),
    pipe_urls=st.lists(URLS, min_size=1, max_size=4),
    words=st.lists(st.text(alphabet="abcdef ", max_size=12), max_size=3),
)
def test_the_address_check_accepts_exactly_the_request_and_catalog_urls(
    request_urls: list[str], pipe_urls: list[str], words: list[str]
) -> None:
    request = " ".join([*words, *request_urls])
    pipe = {
        "nodes": [
            {"id": f"s{index}", "type": "source.feed", "config": {"url": url}}
            for index, url in enumerate(pipe_urls)
        ]
    }

    issues = check_addresses(pipe, extract_urls(request), CATALOG_URLS)

    allowed = set(request_urls) | CATALOG_URLS
    expected_bad = {f"s{index}" for index, url in enumerate(pipe_urls) if url not in allowed}
    assert {issue.node_id for issue in issues} == expected_bad
