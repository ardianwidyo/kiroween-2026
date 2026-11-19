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


def test_the_21st_run_in_a_minute_is_rate_limited(client, mock_network, fixtures_dir):
    mock_network.get("https://news.example.org/rss").respond(
        200, content=(fixtures_dir / "hn_frontpage.rss").read_bytes()
    )

    statuses = [
        client.post("/api/pipes/run", json={"pipe": inline_pipe()}).status_code for _ in range(21)
    ]

    assert statuses[:20] == [200] * 20
    assert statuses[20] == 429


def test_rate_limited_response_uses_the_standard_error_body(client):
    for _ in range(61):
        response = client.post("/api/pipes/validate", json=inline_pipe())
    assert response.status_code == 429
    assert response.json() == {
        "error": {
            "code": "rate_limited",
            "message": "Too many requests. Wait a moment and try again.",
        },
        "retryAfterSeconds": 60,
    }
    assert response.headers["retry-after"] == "60"


def test_each_endpoint_group_has_its_own_budget(client):
    for _ in range(21):
        client.post("/api/pipes/validate", json=inline_pipe())
    assert client.get("/api/pipes").status_code == 200
