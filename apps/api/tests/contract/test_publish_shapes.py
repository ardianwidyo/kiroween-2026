"""The publish response matches specs/004-tombstone-publish/contracts/publish-api.md."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from server.main import create_app

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "publish"


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    app = create_app(resolver=public_resolver, medium_env={"PHANTOM_MEDIUM_PROVIDER": "off"})
    with TestClient(app) as c:
        yield c


def test_the_201_body_has_exactly_the_contract_keys_and_types(client: TestClient) -> None:
    pipe = json.loads((FIXTURES / "pipe_one_source.json").read_text(encoding="utf-8"))

    body = client.post("/api/published", json={"pipe": pipe}).json()

    assert set(body) == {"id", "manageKey", "links", "publishedAt"}
    assert re.fullmatch(r"[a-z2-7]{12}", body["id"])
    assert re.fullmatch(r"[A-Za-z0-9_-]{32}", body["manageKey"])
    assert set(body["links"]) == {"page", "json", "rss"}
    assert all(isinstance(url, str) for url in body["links"].values())
    assert body["links"]["json"].endswith(f"/p/{body['id']}.json")
    assert body["links"]["rss"].endswith(f"/p/{body['id']}.rss")
    parsed = datetime.fromisoformat(body["publishedAt"].replace("Z", "+00:00"))
    assert parsed.tzinfo is not None
