import pytest
from fastapi.testclient import TestClient

from server.main import create_app
from server.routes_pipes import get_now
from tests.integration.helpers import NOW, inline_pipe


@pytest.fixture
def client(public_resolver):
    app = create_app(resolver=public_resolver)
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as c:
        yield c


def test_run_inline_pipe_returns_output_and_per_node_reports(client, mock_network, fixtures_dir):
    mock_network.get("https://news.example.org/rss").respond(
        200,
        content=(fixtures_dir / "hn_frontpage.rss").read_bytes(),
        headers={"content-type": "application/rss+xml"},
    )

    response = client.post("/api/pipes/run", json={"pipe": inline_pipe()})

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"output", "nodes", "durationMs", "startedAt"}
    assert body["startedAt"] == "2026-11-16T03:00:00Z"

    titles = [item["title"] for item in body["output"]]
    assert 0 < len(titles) <= 10
    assert all("ai" in t.casefold() for t in titles)
    dates = [item["published"] for item in body["output"]]
    assert dates == sorted(dates, reverse=True)

    assert set(body["nodes"]) == {"hn", "ai", "newest", "top", "out"}
    hn = body["nodes"]["hn"]
    assert hn["status"] == "success" and hn["count"] == 8 and len(hn["preview"]) == 5
    assert set(hn["preview"][0]) == {"title", "link", "published", "summary", "extra"}


def test_run_requires_exactly_one_of_pipe_or_pipe_id(client):
    assert client.post("/api/pipes/run", json={}).status_code == 422
    both = client.post("/api/pipes/run", json={"pipe": inline_pipe(), "pipeId": "x"})
    assert both.status_code == 422
