"""GET /p/{id}.json and /p/{id}.rss (published through the service, sources faked)."""

from __future__ import annotations

import asyncio
import json
import logging
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import feedparser
import pytest
from fastapi.testclient import TestClient

from publish.service import PublishService
from publish.store import StoreUnavailable
from tests.integration.fake_world import (
    ARXIV,
    HN,
    FakeWorld,
    client_with_world,
    publish_document,
    publish_fixture,
)

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "publish"
GONE_BODY = {"error": {"code": "pipe_gone", "message": "This pipe has been laid to rest."}}


@pytest.fixture
def world() -> FakeWorld:
    return FakeWorld()


@pytest.fixture
def client(public_resolver: Any, world: FakeWorld) -> Iterator[TestClient]:
    yield from client_with_world(public_resolver, world)


_publish_document = publish_document
_publish = publish_fixture


def test_json_and_rss_carry_the_same_items_and_the_right_headers(
    client: TestClient,
) -> None:
    pipe_id = _publish(client)

    as_json = client.get(f"/p/{pipe_id}.json")
    as_rss = client.get(f"/p/{pipe_id}.rss")

    assert as_json.status_code == as_rss.status_code == 200
    assert as_json.headers["content-type"] == "application/json; charset=utf-8"
    assert as_rss.headers["content-type"] == "application/rss+xml; charset=utf-8"
    for response in (as_json, as_rss):
        assert response.headers["cache-control"] == "public, max-age=60"
        assert response.headers["access-control-allow-origin"] == "*"
        assert response.headers["x-robots-tag"] == "noindex"
    json_titles = [item["title"] for item in as_json.json()["items"]]
    rss_titles = [
        e.findtext("title") for e in ET.fromstring(as_rss.content).findall("channel/item")
    ]
    assert json_titles == rss_titles
    assert len(json_titles) == 2
    assert not feedparser.parse(as_rss.content).bozo


def test_the_feeds_name_the_pipe_and_link_to_its_share_page(client: TestClient) -> None:
    pipe_id = _publish(client)

    body = client.get(f"/p/{pipe_id}.json").json()

    assert body["pipe"]["id"] == pipe_id
    assert body["pipe"]["name"] == "Two Sources"
    assert body["pipe"]["url"] == f"http://testserver/p/{pipe_id}"
    assert body["failedSources"] == [] and body["truncated"] is False


@pytest.mark.parametrize("kind", ["json", "rss"])
def test_gone_malformed_and_unpublished_ids_get_one_identical_404(
    client: TestClient, kind: str
) -> None:
    unpublished = _publish(client)
    asyncio.run(client.app.state.publish.store.delete(unpublished))  # type: ignore[attr-defined]

    answers = [
        client.get(f"/p/{pipe_id}.{kind}")
        for pipe_id in (unpublished, "zzzzzzzzzzzz", "NOTVALID123", "a2b3c4d5e6f1")
    ]

    for answer in answers:
        assert answer.status_code == 404
        assert answer.json() == GONE_BODY
        assert answer.headers["cache-control"] == "no-store"
        assert answer.headers["access-control-allow-origin"] == "*"
        assert answer.headers["x-robots-tag"] == "noindex"
    # Not just the same kind of answer: the very same bytes, so an id reveals nothing.
    assert len({a.content for a in answers}) == 1
    assert len({a.headers["content-length"] for a in answers}) == 1


def test_a_failed_source_is_reported_and_the_healthy_items_stay(
    client: TestClient, world: FakeWorld
) -> None:
    world.failing.add(HN)
    pipe_id = _publish(client)

    as_json = client.get(f"/p/{pipe_id}.json")
    as_rss = client.get(f"/p/{pipe_id}.rss")

    assert as_json.status_code == as_rss.status_code == 200
    body = as_json.json()
    assert [f["nodeId"] for f in body["failedSources"]] == ["hn"]
    assert body["failedSources"][0]["label"] == "Hacker News"
    assert body["itemCount"] == 1
    assert b"failedSources" not in as_rss.content and b"404" not in as_rss.content


def test_an_empty_output_is_a_valid_empty_feed(client: TestClient) -> None:
    pipe = json.loads((FIXTURES / "pipe_one_source.json").read_text(encoding="utf-8"))
    pipe["nodes"].insert(
        1,
        {
            "id": "none",
            "type": "filter",
            "config": {"field": "title", "op": "regex", "value": "zzz-no-match"},
        },
    )
    pipe["edges"] = [{"from": "hn", "to": "none"}, {"from": "none", "to": "out"}]
    pipe_id = _publish_document(client, pipe)

    as_json = client.get(f"/p/{pipe_id}.json")
    as_rss = client.get(f"/p/{pipe_id}.rss")

    assert as_json.status_code == 200 and as_json.json()["items"] == []
    assert ET.fromstring(as_rss.content).findall("channel/item") == []


@pytest.mark.parametrize("kind", ["json", "rss"])
def test_when_every_source_fails_both_feeds_are_503_with_retry_after(
    client: TestClient, world: FakeWorld, kind: str
) -> None:
    world.failing.update({HN, ARXIV})
    pipe_id = _publish(client)

    response = client.get(f"/p/{pipe_id}.{kind}")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "feed_unavailable"
    assert response.headers["retry-after"] == "120"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex"


def test_a_store_that_cannot_be_reached_is_503_store_unavailable(client: TestClient) -> None:
    pipe_id = _publish(client)

    class Down:
        def __getattr__(self, _name: str) -> Any:
            async def fail(*_args: Any, **_kwargs: Any) -> Any:
                raise StoreUnavailable

            return fail

    state = client.app.state  # type: ignore[attr-defined]
    deps = state.publish
    state.publish = replace(
        deps,
        service=PublishService(Down(), deps.cache, deps.sources, deps.context),  # type: ignore[arg-type]
    )

    response = client.get(f"/p/{pipe_id}.json")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "store_unavailable"
    assert response.headers["x-robots-tag"] == "noindex"
    assert response.headers["access-control-allow-origin"] == "*"


def test_the_61st_request_in_a_minute_is_429_with_the_feed_headers(client: TestClient) -> None:
    pipe_id = _publish(client)

    codes = [client.get(f"/p/{pipe_id}.json").status_code for _ in range(61)]

    assert codes[:60] == [200] * 60
    assert codes[60] == 429
    limited = client.get(f"/p/{pipe_id}.json")
    assert limited.json()["retryAfterSeconds"] > 0
    assert limited.headers["x-robots-tag"] == "noindex"
    assert limited.headers["access-control-allow-origin"] == "*"
    assert limited.headers["cache-control"] == "no-store"


def test_100_concurrent_requests_call_each_source_once(
    client: TestClient, world: FakeWorld
) -> None:
    pipe_id = _publish(client)
    world.delay = 0.05

    async def burst() -> list[int]:
        import httpx

        transport = httpx.ASGITransport(app=client.app)  # type: ignore[arg-type]
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
            replies = await asyncio.gather(*(http.get(f"/p/{pipe_id}.json") for _ in range(100)))
        return [r.status_code for r in replies]

    from server.limits import limiter

    limiter.enabled = False
    try:
        codes = asyncio.run(burst())
    finally:
        limiter.enabled = True

    assert codes == [200] * 100
    assert world.calls == {HN: 1, ARXIV: 1}


def test_an_update_makes_the_next_read_a_new_run(client: TestClient, world: FakeWorld) -> None:
    pipe_id = _publish(client)
    client.get(f"/p/{pipe_id}.json")
    assert world.calls[HN] == 1
    client.get(f"/p/{pipe_id}.json")
    assert world.calls[HN] == 1  # served from the snapshot

    store = client.app.state.publish.store  # type: ignore[attr-defined]
    pipe = json.loads((FIXTURES / "pipe_two_sources.json").read_text(encoding="utf-8"))
    version = asyncio.run(store.update(pipe_id, pipe, datetime.now(UTC)))
    client.app.state.publish.cache.drop(pipe_id)  # type: ignore[attr-defined]

    assert version == 2
    client.get(f"/p/{pipe_id}.json")
    assert world.calls[HN] == 2


def test_a_read_refreshes_last_opened_at_at_most_once_an_hour(client: TestClient) -> None:
    pipe_id = _publish(client)
    store = client.app.state.publish.store  # type: ignore[attr-defined]
    first = asyncio.run(store.get(pipe_id)).last_opened_at

    client.get(f"/p/{pipe_id}.json")
    client.get(f"/p/{pipe_id}.json")

    assert asyncio.run(store.get(pipe_id)).last_opened_at == first  # opened within the hour


def test_a_feed_answer_logs_the_id_and_outcome_but_no_item_text(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    pipe_id = _publish(client)

    with caplog.at_level(logging.INFO, logger="phantom_pipes"):
        client.get(f"/p/{pipe_id}.json")

    lines = [r.getMessage() for r in caplog.records if r.name == "phantom_pipes"]
    assert any(f"id={pipe_id}" in line and "outcome=ok" in line for line in lines)
    assert not any("from https://" in line for line in lines)
