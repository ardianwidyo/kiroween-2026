import copy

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


def cyclic():
    pipe = copy.deepcopy(inline_pipe())
    pipe["edges"].append({"from": "out", "to": "hn"})
    return pipe


def test_validate_accepts_a_good_pipe(client):
    response = client.post("/api/pipes/validate", json=inline_pipe())
    assert response.status_code == 200
    assert response.json() == {"valid": True, "issues": []}


def test_validate_reports_issues_with_a_200(client):
    response = client.post("/api/pipes/validate", json=cyclic())
    assert response.status_code == 200
    body = response.json()
    assert body["valid"] is False
    assert {"code": "cycle"}.items() <= body["issues"][0].items() or "cycle" in {
        i["code"] for i in body["issues"]
    }
    assert all({"code", "message"} <= set(i) for i in body["issues"])


def test_validate_rejects_a_body_that_is_not_json(client):
    response = client.post(
        "/api/pipes/validate", content=b"{not json", headers={"content-type": "application/json"}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "bad_request"


def test_validate_accepts_any_json_value_and_reports_a_schema_issue(client):
    response = client.post("/api/pipes/validate", json=["not", "a", "pipe"])
    assert response.status_code == 200 and response.json()["valid"] is False


def test_run_refuses_an_invalid_pipe_before_fetching_anything(client, mock_network):
    response = client.post("/api/pipes/run", json={"pipe": cyclic()})

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "invalid_pipe"
    assert "cycle" in {i["code"] for i in body["issues"]}
    assert mock_network.calls.call_count == 0


def test_run_with_a_non_json_body_is_a_400(client):
    response = client.post(
        "/api/pipes/run", content=b"{not json", headers={"content-type": "application/json"}
    )
    assert response.status_code == 400


def test_a_body_over_256_kb_is_rejected_with_413(client):
    response = client.post("/api/pipes/validate", content=b" " * 300_000)
    assert response.status_code == 413


def test_deeply_nested_json_is_a_400_not_a_500(client):
    body = b"[" * 100_000 + b"]" * 100_000
    response = client.post(
        "/api/pipes/validate", content=body, headers={"content-type": "application/json"}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "bad_request"
