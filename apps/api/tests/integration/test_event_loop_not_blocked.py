"""Heavy synchronous work (parsing, validation, operators) must not freeze the event loop.

Each test makes the heavy step take 0.3 s using ``time.sleep``, which releases the GIL. If
the step runs on the event-loop thread, a ticker task sees a gap of about 0.3 s. If it runs
in a worker thread, the ticker keeps going.
"""

import asyncio
import time
from datetime import UTC, datetime

import httpx
import pytest

import engine.runner as runner_module
import server.routes_pipes as routes_module
import sources.feed as feed_module
import sources.json_source as json_module
from engine.schema_models import Pipe
from engine.source_types import SourceResult
from server.main import create_app
from sources.http import FetchContext
from tests.integration.helpers import inline_pipe

BLOCK_SECONDS = 0.3
MAX_ACCEPTABLE_LAG = 0.15
PUBLIC = "93.184.216.34"
NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)


async def measure_lag(work):
    """Run ``work`` and return (its result, the longest pause the event loop suffered)."""
    loop = asyncio.get_running_loop()
    longest = 0.0
    stop = False

    async def ticker():
        nonlocal longest
        last = loop.time()
        while not stop:
            await asyncio.sleep(0.01)
            now = loop.time()
            longest = max(longest, now - last - 0.01)
            last = now

    task = asyncio.create_task(ticker())
    await asyncio.sleep(0.05)  # let the ticker start
    try:
        result = await work
    finally:
        stop = True
        await task
    return result, longest


def slow(function):
    def wrapper(*args, **kwargs):
        time.sleep(BLOCK_SECONDS)
        return function(*args, **kwargs)

    return wrapper


async def public_resolver(_host):
    return [PUBLIC]


@pytest.fixture
async def context():
    async with httpx.AsyncClient() as client:
        yield FetchContext(client, public_resolver)


async def test_the_measurement_itself_detects_a_blocked_loop():
    async def blocking():
        time.sleep(BLOCK_SECONDS)

    _, lag = await measure_lag(blocking())
    assert lag > BLOCK_SECONDS * 0.8


async def test_parsing_a_feed_does_not_block_the_loop(
    context, mock_network, fixtures_dir, monkeypatch
):
    mock_network.get("https://news.example.org/rss").respond(
        200, content=(fixtures_dir / "hn_frontpage.rss").read_bytes()
    )
    monkeypatch.setattr(feed_module.feedparser, "parse", slow(feed_module.feedparser.parse))
    config = Pipe.model_validate(inline_pipe()).nodes[0].config

    result, lag = await measure_lag(feed_module.fetch_feed(config, context))

    assert len(result.items) == 8
    assert lag < MAX_ACCEPTABLE_LAG


async def test_parsing_json_does_not_block_the_loop(context, mock_network, monkeypatch):
    mock_network.get("https://api.example.org/items").respond(200, json=[{"title": "a"}])
    monkeypatch.setattr(json_module, "from_record", slow(json_module.from_record))
    pipe = inline_pipe()
    pipe["nodes"][0] = {
        "id": "hn",
        "type": "source.json",
        "config": {"url": "https://api.example.org/items"},
    }
    config = Pipe.model_validate(pipe).nodes[0].config

    result, lag = await measure_lag(json_module.fetch_json(config, context))

    assert [i.title for i in result.items] == ["a"]
    assert lag < MAX_ACCEPTABLE_LAG


async def test_operators_do_not_block_the_loop(monkeypatch):
    original = runner_module.OPERATORS["limit"]
    monkeypatch.setitem(runner_module.OPERATORS, "limit", slow(original))

    async def fetch(_config, _context):
        return SourceResult([])

    pipe = Pipe.model_validate(inline_pipe())
    work = runner_module.run_pipe(pipe, sources={"source.feed": fetch}, context=None, now=NOW)

    result, lag = await measure_lag(work)

    assert result.nodes["top"].status == "success"
    assert lag < MAX_ACCEPTABLE_LAG


@pytest.mark.parametrize("path", ["/api/pipes/validate", "/api/pipes/run"])
async def test_validating_a_pipe_does_not_block_the_loop(path, monkeypatch, public_resolver):
    monkeypatch.setattr(routes_module, "validate_pipe", slow(routes_module.validate_pipe))
    app = create_app(resolver=public_resolver)
    body = inline_pipe() if path.endswith("validate") else {"pipe": {"nodes": "not a pipe"}}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        _, lag = await measure_lag(c.post(path, json=body))

    assert lag < MAX_ACCEPTABLE_LAG
