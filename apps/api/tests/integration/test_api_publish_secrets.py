"""The manage key and its digest never leave the service; no pipe or item text is logged."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from publish.ids import hash_key
from publish.tables import published_pipes
from tests.integration.fake_world import FakeWorld, client_with_world

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "publish"
MARKER = "pipe-text-marker-24680"
KEY_HEADER = "X-Manage-Key"


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    yield from client_with_world(public_resolver, FakeWorld())


def _everything_a_visitor_can_ask(client: TestClient, pipe_id: str, key: str) -> list[Any]:
    """Every endpoint, success and failure paths, as the owner and as a stranger."""
    pipe = json.loads((FIXTURES / "pipe_two_sources.json").read_text(encoding="utf-8"))
    pipe["description"] = MARKER
    wrong = {KEY_HEADER: "wrong-key-wrong-key-wrong-key-12"}
    broken = {**pipe, "edges": [*pipe["edges"], {"from": "out", "to": "hn"}]}
    return [
        client.get(f"/api/published/{pipe_id}"),
        client.post(f"/api/published/{pipe_id}/run"),
        client.get(f"/p/{pipe_id}.json"),
        client.get(f"/p/{pipe_id}.rss"),
        client.get("/p/zzzzzzzzzzzz.json"),
        client.get("/p/NOTVALID123.rss"),
        client.get("/api/published/zzzzzzzzzzzz"),
        client.post("/api/published/zzzzzzzzzzzz/run"),
        client.put(f"/api/published/{pipe_id}", json={"pipe": pipe}, headers={KEY_HEADER: key}),
        client.put(f"/api/published/{pipe_id}", json={"pipe": pipe}, headers=wrong),
        client.put(f"/api/published/{pipe_id}", json={"pipe": broken}, headers={KEY_HEADER: key}),
        client.put(f"/api/published/{pipe_id}", json={"nope": True}, headers={KEY_HEADER: key}),
        client.delete(f"/api/published/{pipe_id}", headers=wrong),
        client.delete("/api/published/NOTVALID123", headers=wrong),
        client.post("/api/published", json={"pipe": broken}),
        client.post("/api/published", json={"pipe": "nope"}),
    ]


def test_the_key_and_its_digest_are_in_no_response_and_no_log_line(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO):
        pipe = json.loads((FIXTURES / "pipe_two_sources.json").read_text(encoding="utf-8"))
        pipe["description"] = MARKER
        created = client.post("/api/published", json={"pipe": pipe}).json()
        pipe_id, key = created["id"], created["manageKey"]
        digest = hash_key(key)

        responses = _everything_a_visitor_can_ask(client, pipe_id, key)
        client.delete(f"/api/published/{pipe_id}", headers={KEY_HEADER: key})

    for response in responses:
        haystack = response.text + json.dumps(dict(response.headers))
        assert key not in haystack, response.request.url
        assert digest not in haystack, response.request.url
        assert "key_hash" not in haystack and "keyHash" not in haystack
    logs = "\n".join(r.getMessage() for r in caplog.records)
    assert key not in logs and digest not in logs
    assert MARKER not in logs  # pipe text
    assert "from https://" not in logs  # item text


def test_item_and_pipe_text_are_never_logged_even_at_error_level_paths(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    pipe = json.loads((FIXTURES / "pipe_two_sources.json").read_text(encoding="utf-8"))
    pipe["name"] = MARKER
    with caplog.at_level(logging.DEBUG, logger="phantom_pipes"):
        pipe_id = client.post("/api/published", json={"pipe": pipe}).json()["id"]
        client.get(f"/p/{pipe_id}.json")
        client.get(f"/p/{pipe_id}.rss")
        client.post(f"/api/published/{pipe_id}/run")

    ours = "\n".join(r.getMessage() for r in caplog.records if r.name == "phantom_pipes")
    assert pipe_id in ours
    assert MARKER not in ours and "from https://" not in ours


def test_the_stored_row_holds_no_results_and_no_visitor_data(client: TestClient) -> None:
    pipe = json.loads((FIXTURES / "pipe_two_sources.json").read_text(encoding="utf-8"))
    created = client.post("/api/published", json={"pipe": pipe}).json()
    client.get(f"/p/{created['id']}.json")
    client.post(f"/api/published/{created['id']}/run")
    deps = client.app.state.publish  # type: ignore[attr-defined]

    record = asyncio.run(deps.store.get(created["id"]))

    assert {c.name for c in published_pipes.columns} == {
        "id",
        "pipe",
        "key_hash",
        "version",
        "created_at",
        "updated_at",
        "last_opened_at",
    }
    assert record.pipe == pipe  # the definition as published, nothing added
    stored_text = json.dumps(record.pipe) + record.key_hash
    assert "from https://" not in stored_text  # no run results
    for visitor in ("testclient", "127.0.0.1", "testserver", "user-agent"):
        assert visitor not in stored_text
    assert record.key_hash == hash_key(created["manageKey"]) != created["manageKey"]


def test_the_database_has_only_the_one_table(client: TestClient) -> None:
    deps = client.app.state.publish  # type: ignore[attr-defined]

    async def tables() -> list[str]:
        async with deps.engine.connect() as connection:
            return list(await connection.run_sync(lambda c: inspect(c).get_table_names()))

    assert asyncio.run(tables()) == ["published_pipes"]
