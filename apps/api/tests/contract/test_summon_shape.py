"""The summon response matches specs/003-seance-medium/contracts/medium-api.md exactly."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from server.main import create_app

PIPE_KEYS = {
    "outcome",
    "pipe",
    "name",
    "description",
    "sources",
    "leftOut",
    "attempts",
    "savedAnswer",
}
SCRIPT = {"PHANTOM_MEDIUM_PROVIDER": "scripted", "PHANTOM_MEDIUM_SCRIPT": "valid,decline"}


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver, medium_env=SCRIPT)) as c:
        yield c


def test_the_pipe_body_has_exactly_the_contract_keys_and_types(client: TestClient) -> None:
    body = client.post("/api/medium/summon", json={"request": "Hacker News and arXiv AI"}).json()

    assert set(body) == PIPE_KEYS
    assert body["outcome"] == "pipe"
    assert isinstance(body["pipe"], dict)
    assert isinstance(body["name"], str) and body["name"]
    assert isinstance(body["description"], str) and body["description"]
    assert isinstance(body["leftOut"], list)
    assert body["attempts"] in (1, 2)
    assert isinstance(body["savedAnswer"], bool)
    for source in body["sources"]:
        assert set(source) == {"nodeId", "origin"}
        assert source["origin"] in {"request", "catalog"}


def test_the_declined_body_has_exactly_the_contract_keys(client: TestClient) -> None:
    client.post("/api/medium/summon", json={"request": "first"})  # consumes "valid"

    body = client.post("/api/medium/summon", json={"request": "write me a poem"}).json()

    assert set(body) == {"outcome", "reason", "attempts"}
    assert body["outcome"] == "declined"


def test_every_source_node_of_the_pipe_is_described(client: TestClient) -> None:
    body = client.post("/api/medium/summon", json={"request": "Hacker News and arXiv AI"}).json()

    source_ids = {n["id"] for n in body["pipe"]["nodes"] if n["type"].startswith("source.")}
    assert {s["nodeId"] for s in body["sources"]} == source_ids


def test_the_summoned_pipe_is_accepted_by_the_validator(client: TestClient) -> None:
    pipe = client.post("/api/medium/summon", json={"request": "Hacker News and arXiv AI"}).json()[
        "pipe"
    ]

    assert client.post("/api/pipes/validate", json=pipe).json()["valid"] is True
