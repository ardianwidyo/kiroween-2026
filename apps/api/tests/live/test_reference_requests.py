"""Opt-in, billed: the reference requests against the configured AI provider.

    uv run pytest -m live apps/api/tests/live/test_reference_requests.py -s

Needs a working provider (for Bedrock: AWS credentials and ``AWS_REGION``). Covers SC-001
(demo request in under 20 s, 9 of 10 times), SC-002 (at least 90% of the reference
requests give a checked pipe within two attempts) and SC-004 (addresses written in a
request appear unchanged).
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass

import pytest

from medium.addresses import extract_urls
from medium.service import MediumError, PipeOutcome, SummonDeps, summon, unavailable_reason
from medium.setup import build_deps

pytestmark = [pytest.mark.live, pytest.mark.real_network]

DEMO = (
    "Merge tech news from Hacker News and arXiv AI, keep only items mentioning AI, "
    "remove duplicates, newest first, top 10."
)
TOPIC_REQUESTS = [
    "The 5 newest machine learning papers from arXiv.",
    "NPR technology news, newest first, top 10.",
    "Space news from Space.com and SpaceNews that mention Mars, newest first, top 5.",
    "The strongest earthquakes this week from USGS, top 10.",
    "Science stories from Ars Technica and Phys.org with no duplicates, top 8.",
]
URL_REQUESTS = [
    "Take https://hnrss.org/newest and https://hnrss.org/show, merge them, newest first, top 5.",
    "Read https://example.org/team-news.xml and keep items mentioning launch, top 3.",
    "Merge https://feeds.npr.org/1001/rss.xml with Hacker News, remove duplicates, top 10.",
]
DEMO_RUNS = int(os.environ.get("PHANTOM_LIVE_DEMO_RUNS", "10"))


@dataclass(frozen=True)
class Row:
    request: str
    result: str
    seconds: float


@pytest.fixture(scope="module")
def deps() -> SummonDeps:
    built = build_deps(os.environ)
    if unavailable_reason(built) is not None:
        pytest.skip("no usable AI provider is configured")
    return built


async def _timed(request: str, deps: SummonDeps) -> tuple[str, float, PipeOutcome | None]:
    started = time.monotonic()
    try:
        outcome = await summon(request, None, deps)
    except MediumError as error:
        return f"error:{error.kind}", time.monotonic() - started, None
    seconds = time.monotonic() - started
    if isinstance(outcome, PipeOutcome):
        return f"pipe({outcome.attempts})", seconds, outcome
    return type(outcome).__name__, seconds, None


async def test_the_demo_request_is_fast_enough_nine_times_out_of_ten(deps: SummonDeps) -> None:
    times = []
    for _ in range(DEMO_RUNS):
        result, seconds, _ = await _timed(DEMO, deps)
        times.append((result, seconds))
        print(f"demo: {result} in {seconds:.1f}s")

    fast = [t for result, t in times if result.startswith("pipe") and t < 20]
    assert len(fast) >= 0.9 * len(times)


async def test_the_reference_requests_give_checked_pipes_and_keep_addresses(
    deps: SummonDeps,
) -> None:
    requests = [example.request for example in deps.saved] + TOPIC_REQUESTS + URL_REQUESTS
    assert len(requests) >= 10
    rows: list[Row] = []
    pipes = 0
    for request in requests:
        result, seconds, outcome = await _timed(request, deps)
        rows.append(Row(request, result, seconds))
        if outcome is None:
            continue
        pipes += 1
        sources = {
            node["config"]["url"]
            for node in outcome.pipe["nodes"]
            if node["type"].startswith("source.")
        }
        assert extract_urls(request) <= sources, f"an address was changed for: {request}"

    print("\n" + "\n".join(f"{r.result:>12} {r.seconds:5.1f}s  {r.request[:80]}" for r in rows))
    assert pipes >= 0.9 * len(requests)
