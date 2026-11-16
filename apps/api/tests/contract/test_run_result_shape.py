"""The run result matches specs/001-pipe-engine/contracts/http-api.md exactly."""

import pytest
from fastapi.testclient import TestClient

from server.main import create_app
from server.routes_pipes import get_now
from tests.integration.helpers import NOW, inline_pipe

RESULT_KEYS = {"output", "nodes", "durationMs", "startedAt"}
REPORT_KEYS = {
    "status",
    "count",
    "preview",
    "warnings",
    "truncated",
    "upstreamErrors",
    "durationMs",
}
ITEM_KEYS = {"title", "link", "published", "summary", "extra"}
ERROR_KEYS = {"code", "message", "hint"}
STATUSES = {"success", "error", "skipped"}
ERROR_CODES = {
    "fetch_failed",
    "http_status",
    "timeout",
    "too_large",
    "blocked_url",
    "parse_error",
    "internal",
}


@pytest.fixture
def client(public_resolver):
    app = create_app(resolver=public_resolver)
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as c:
        yield c


def run(client, url):
    pipe = inline_pipe(url)
    pipe["nodes"].append(
        {"id": "unused", "type": "source.feed", "config": {"url": "https://unused.test/"}}
    )
    response = client.post("/api/pipes/run", json={"pipe": pipe})
    assert response.status_code == 200, response.text
    return response.json()


def assert_matches_contract(body):
    assert set(body) == RESULT_KEYS
    assert isinstance(body["durationMs"], int) and body["startedAt"].endswith("Z")
    for item in body["output"]:
        assert set(item) == ITEM_KEYS
    for report in body["nodes"].values():
        assert report["status"] in STATUSES
        allowed = REPORT_KEYS | ({"error"} if report["status"] == "error" else set())
        assert set(report) == allowed
        assert len(report["preview"]) <= 5 and report["count"] >= len(report["preview"])
        for item in report["preview"]:
            assert set(item) == ITEM_KEYS
        if report["status"] == "error":
            assert set(report["error"]) == ERROR_KEYS
            assert report["error"]["code"] in ERROR_CODES


def test_successful_run_matches_the_contract(client, mock_network, fixtures_dir):
    mock_network.get("https://news.example.org/rss").respond(
        200, content=(fixtures_dir / "hn_frontpage.rss").read_bytes()
    )
    body = run(client, "https://news.example.org/rss")
    assert_matches_contract(body)
    assert body["nodes"]["unused"]["status"] == "skipped"


def test_run_with_a_failing_source_matches_the_contract(client, mock_network):
    mock_network.get("https://news.example.org/rss").respond(503)
    body = run(client, "https://news.example.org/rss")
    assert_matches_contract(body)
    assert body["nodes"]["hn"]["error"]["code"] == "http_status"
