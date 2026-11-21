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
from tests.integration.fake_world import (
    ARXIV,
    HN,
    FakeWorld,
    client_with_world,
    publish_fixture,
)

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


# --- US3: the definition and the shared run, for the share page -------------------------------

GONE = {"error": {"code": "pipe_gone", "message": "This pipe has been laid to rest."}}


@pytest.fixture
def world() -> FakeWorld:
    return FakeWorld()


@pytest.fixture
def shared(public_resolver: Any, world: FakeWorld) -> Iterator[TestClient]:
    yield from client_with_world(public_resolver, world)


def test_get_returns_the_definition_and_never_the_key_or_its_digest(shared: TestClient) -> None:
    published = shared.post(
        "/api/published",
        json={"pipe": json.loads((FIXTURES / "pipe_two_sources.json").read_text())},
    ).json()

    response = shared.get(f"/api/published/{published['id']}")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"id", "pipe", "publishedAt", "updatedAt", "links"}
    assert body["pipe"]["name"] == "Two Sources"
    assert body["links"] == published["links"]
    assert published["manageKey"] not in response.text
    assert "key_hash" not in response.text and "keyHash" not in response.text


@pytest.mark.parametrize("pipe_id", ["zzzzzzzzzzzz", "NOTVALID123", "a2b3c4d5e6f1"])
def test_get_of_an_unknown_or_malformed_id_is_the_one_404(shared: TestClient, pipe_id: str) -> None:
    response = shared.get(f"/api/published/{pipe_id}")

    assert response.status_code == 404
    assert response.json() == GONE


def test_run_returns_the_shared_snapshot_and_matches_the_feed(shared: TestClient) -> None:
    pipe_id = publish_fixture(shared)

    run = shared.post(f"/api/published/{pipe_id}/run")
    feed = shared.get(f"/p/{pipe_id}.json").json()

    assert run.status_code == 200
    body = run.json()
    assert set(body) == {"result", "producedAt", "ageSeconds", "truncated"}
    assert set(body["result"]) >= {"output", "nodes", "durationMs", "startedAt"}
    assert body["result"]["output"] == feed["items"]  # SC-002: one run, the same items
    assert body["producedAt"] == feed["producedAt"]
    assert 0 <= body["ageSeconds"] <= 240
    assert body["truncated"] is False


def test_a_run_where_every_source_failed_is_still_200(shared: TestClient, world: FakeWorld) -> None:
    world.failing.update({HN, ARXIV})
    pipe_id = publish_fixture(shared)

    response = shared.post(f"/api/published/{pipe_id}/run")

    assert response.status_code == 200
    statuses = {n["status"] for n in response.json()["result"]["nodes"].values()}
    assert "error" in statuses


def test_run_of_an_unknown_id_is_the_one_404(shared: TestClient) -> None:
    response = shared.post("/api/published/zzzzzzzzzzzz/run")

    assert response.status_code == 404 and response.json() == GONE


def test_the_21st_run_in_a_minute_is_rate_limited(shared: TestClient) -> None:
    pipe_id = publish_fixture(shared)

    codes = [shared.post(f"/api/published/{pipe_id}/run").status_code for _ in range(21)]

    assert codes[:20] == [200] * 20
    assert codes[20] == 429


# --- US4: update and unpublish with the manage key ---------------------------------------------

KEY = "X-Manage-Key"
INVALID_KEY = {
    "error": {"code": "invalid_manage_key", "message": "That key does not open this pipe."}
}


def _publish_with_key(client: TestClient) -> tuple[str, str]:
    body = client.post(
        "/api/published", json={"pipe": json.loads((FIXTURES / "pipe_one_source.json").read_text())}
    ).json()
    return str(body["id"]), str(body["manageKey"])


def _two_sources() -> dict[str, Any]:
    return json.loads((FIXTURES / "pipe_two_sources.json").read_text())  # type: ignore[no-any-return]


def test_update_with_the_key_keeps_the_links_and_serves_the_new_items(
    shared: TestClient,
) -> None:
    pipe_id, key = _publish_with_key(shared)
    before = shared.get(f"/p/{pipe_id}.json").json()
    assert before["itemCount"] == 1 and before["pipe"]["name"] == "One Source"

    response = shared.put(
        f"/api/published/{pipe_id}", json={"pipe": _two_sources()}, headers={KEY: key}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == pipe_id and body["pipe"]["name"] == "Two Sources"
    assert set(body) == {"id", "pipe", "publishedAt", "updatedAt", "links"}
    assert key not in response.text
    after = shared.get(f"/p/{pipe_id}.json").json()
    assert after["pipe"]["name"] == "Two Sources" and after["itemCount"] == 2
    assert [i["title"] for i in after["items"]] != [i["title"] for i in before["items"]]
    rss = shared.get(f"/p/{pipe_id}.rss").text
    assert rss.count("<item>") == 2


@pytest.mark.parametrize("method", ["put", "delete"])
@pytest.mark.parametrize("case", ["no_key", "wrong_key", "unknown_id", "malformed_id", "empty_key"])
def test_every_key_failure_is_the_one_identical_401(
    shared: TestClient, method: str, case: str
) -> None:
    pipe_id, _key = _publish_with_key(shared)
    target = {"unknown_id": "zzzzzzzzzzzz", "malformed_id": "NOTVALID123"}.get(case, pipe_id)
    headers = (
        {}
        if case == "no_key"
        else {KEY: "" if case == "empty_key" else "not-the-key-at-all-1234567890ab"}
    )
    kwargs: dict[str, Any] = {"headers": headers}
    if method == "put":
        kwargs["json"] = {"pipe": _two_sources()}

    response = getattr(shared, method)(f"/api/published/{target}", **kwargs)

    assert response.status_code == 401
    assert response.json() == INVALID_KEY
    assert shared.get(f"/p/{pipe_id}.json").json()["pipe"]["name"] == "One Source"  # untouched


def test_delete_with_the_key_makes_all_three_links_gone(shared: TestClient) -> None:
    pipe_id, key = _publish_with_key(shared)

    response = shared.delete(f"/api/published/{pipe_id}", headers={KEY: key})

    assert response.status_code == 204 and response.content == b""
    for path in (f"/api/published/{pipe_id}", f"/p/{pipe_id}.json", f"/p/{pipe_id}.rss"):
        gone = shared.get(path)
        assert gone.status_code == 404 and gone.json() == GONE


def test_the_31st_management_request_in_an_hour_is_429(shared: TestClient) -> None:
    pipe_id, _key = _publish_with_key(shared)

    codes = [
        shared.delete(f"/api/published/{pipe_id}", headers={KEY: "wrong"}).status_code
        for _ in range(31)
    ]

    assert codes[:30] == [401] * 30
    assert codes[30] == 429


def test_update_with_an_invalid_pipe_is_422_and_the_old_version_keeps_being_served(
    shared: TestClient,
) -> None:
    pipe_id, key = _publish_with_key(shared)
    broken = _two_sources()
    broken["edges"].append({"from": "out", "to": "hn"})

    response = shared.put(f"/api/published/{pipe_id}", json={"pipe": broken}, headers={KEY: key})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_pipe"
    assert any(i["code"] == "cycle" for i in response.json()["issues"])
    assert shared.get(f"/p/{pipe_id}.json").json()["pipe"]["name"] == "One Source"


def test_the_key_is_never_logged(shared: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    pipe_id, key = _publish_with_key(shared)

    with caplog.at_level(logging.DEBUG):
        shared.put(f"/api/published/{pipe_id}", json={"pipe": _two_sources()}, headers={KEY: key})
        shared.delete(f"/api/published/{pipe_id}", headers={KEY: key})

    ours = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("phantom_pipes"))
    assert key not in ours
    assert pipe_id in ours
