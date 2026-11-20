"""POST /api/published over HTTP (a TestClient with a temporary SQLite file)."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from publish.service import PublishService
from publish.store import StoreUnavailable
from server.main import create_app

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "publish"
OFF = {"PHANTOM_MEDIUM_PROVIDER": "off"}


def _pipe(name: str = "pipe_one_source.json") -> dict[str, Any]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))  # type: ignore[no-any-return]


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver, medium_env=OFF)) as c:
        yield c


def _publish(client: TestClient, pipe: dict[str, Any] | None = None) -> Any:
    return client.post("/api/published", json={"pipe": pipe or _pipe()})


def test_a_publish_returns_the_id_the_key_and_the_three_links(client: TestClient) -> None:
    response = _publish(client)

    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"id", "manageKey", "links", "publishedAt"}
    assert len(body["id"]) == 12 and len(body["manageKey"]) == 32
    base = "http://testserver"
    assert body["links"] == {
        "page": f"{base}/p/{body['id']}",
        "json": f"{base}/p/{body['id']}.json",
        "rss": f"{base}/p/{body['id']}.rss",
    }


def test_the_links_use_the_public_url_when_one_is_set(public_resolver: Any, tmp_path: Path) -> None:
    env = {
        "PHANTOM_DB_PATH": str(tmp_path / "p.db"),
        "PHANTOM_PUBLIC_URL": "https://pipes.example/",
    }
    with TestClient(create_app(resolver=public_resolver, medium_env=OFF, publish_env=env)) as c:
        body = _publish(c).json()

    assert body["links"]["page"] == f"https://pipes.example/p/{body['id']}"


def test_an_invalid_pipe_is_a_422_with_the_issues(client: TestClient) -> None:
    broken = _pipe()
    broken["edges"].append({"from": "out", "to": "hn"})

    response = _publish(client, broken)

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "invalid_pipe"
    assert any(issue["code"] == "cycle" for issue in body["issues"])


def test_a_pipe_with_no_source_is_a_422_with_the_no_source_issue(client: TestClient) -> None:
    no_source = {**_pipe(), "nodes": [{"id": "out", "type": "output", "config": {}}], "edges": []}

    response = _publish(client, no_source)

    assert response.status_code == 422
    assert [i["code"] for i in response.json()["issues"]] == ["no_source"]


@pytest.mark.parametrize(
    "body",
    [{}, {"pipe": "nope"}, {"pipe": {}, "surprise": True}, {"pipe": None}],
)
def test_a_badly_shaped_request_is_a_422(client: TestClient, body: dict[str, Any]) -> None:
    response = client.post("/api/published", json=body)

    assert response.status_code == 422
    assert response.json()["error"]["code"] in {"invalid_request", "invalid_pipe"}


def test_a_body_above_256_kb_is_a_413(client: TestClient) -> None:
    huge = _pipe()
    huge["description"] = "x" * (260 * 1024)

    assert _publish(client, huge).status_code == 413


def test_the_11th_publish_in_an_hour_is_rate_limited(client: TestClient) -> None:
    codes = [_publish(client).status_code for _ in range(11)]

    assert codes[:10] == [201] * 10
    assert codes[10] == 429
    response = _publish(client)
    assert response.headers["retry-after"] == str(response.json()["retryAfterSeconds"])


def test_an_unreachable_store_is_a_503(client: TestClient) -> None:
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

    response = _publish(client)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "store_unavailable"


def test_nothing_secret_or_pipe_shaped_is_logged_or_returned_twice(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    secret_pipe = _pipe()
    secret_pipe["description"] = "pipe-text-marker-98765"

    with caplog.at_level(logging.DEBUG):
        body = _publish(client, secret_pipe).json()

    assert "key_hash" not in json.dumps(body)
    # Our own loggers only: the SQL driver's DEBUG log of statement parameters is not ours.
    ours = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("phantom_pipes"))
    assert "pipe-text-marker-98765" not in ours
    assert body["manageKey"] not in ours
    assert body["id"] in ours
