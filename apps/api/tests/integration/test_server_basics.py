import logging

import pytest
from fastapi.testclient import TestClient

from server.main import create_app


@pytest.fixture
def client():
    app = create_app()

    @app.get("/api/_boom")
    async def boom():
        raise RuntimeError("secret internal detail at C:/srv/app.py")

    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def test_docs_are_served(client):
    assert client.get("/api/docs").status_code == 200
    assert client.get("/api/openapi.json").status_code == 200


def test_unknown_route_returns_generic_error_body(client):
    response = client.get("/api/nope")
    assert response.status_code == 404
    body = response.json()
    assert set(body) == {"error"} and set(body["error"]) == {"code", "message"}
    assert body["error"]["code"] == "not_found"


def test_unexpected_exception_returns_generic_500_without_details(client, caplog):
    with caplog.at_level(logging.ERROR):
        response = client.get("/api/_boom")
    assert response.status_code == 500
    text = response.text
    assert "secret internal detail" not in text and "app.py" not in text
    assert response.json()["error"]["code"] == "internal"
    assert "secret internal detail" in caplog.text  # details are logged server side


def test_oversized_body_is_rejected_with_413(client):
    response = client.post(
        "/api/pipes/validate", content=b"x" * 300_000, headers={"content-type": "application/json"}
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"


def test_cors_allows_only_configured_origin(client):
    ok = client.get("/api/docs", headers={"Origin": "http://localhost:5173"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    other = client.get("/api/docs", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in other.headers
