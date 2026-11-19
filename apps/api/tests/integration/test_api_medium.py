"""POST /api/medium/summon over HTTP, with the scripted provider (no AI is ever called)."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from medium.health import ProviderHealth
from medium.providers.scripted import ScriptedProvider
from server.main import create_app

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "medium"
VALID = (FIXTURES / "valid_answer.json").read_text(encoding="utf-8")
DEMO = "Merge tech news from Hacker News and arXiv AI, newest first, top 10."
SCRIPT = {"PHANTOM_MEDIUM_PROVIDER": "scripted", "PHANTOM_MEDIUM_SCRIPT": "valid"}


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver, medium_env=SCRIPT)) as c:
        yield c


def _script(client: TestClient, *steps: str) -> ScriptedProvider:
    """Swap in a fresh script, e.g. ``_script(client, "invalid", "valid")``."""
    provider = ScriptedProvider.from_names(",".join(steps), {"valid": VALID})
    state = client.app.state  # type: ignore[attr-defined]
    state.medium = replace(state.medium, provider=provider)
    return provider


def test_a_summon_returns_a_checked_pipe(client: TestClient) -> None:
    response = client.post("/api/medium/summon", json={"request": DEMO})

    assert response.status_code == 200
    body = response.json()
    assert body["outcome"] == "pipe"
    assert body["attempts"] == 1
    assert body["savedAnswer"] is False
    assert body["name"] == body["pipe"]["name"]


def test_the_summoned_pipe_passes_the_public_validator(client: TestClient) -> None:
    pipe = client.post("/api/medium/summon", json={"request": DEMO}).json()["pipe"]

    verdict = client.post("/api/pipes/validate", json=pipe).json()

    assert verdict == {"valid": True, "issues": []}


def test_a_decline_is_a_normal_response(client: TestClient) -> None:
    _script(client, "decline")

    body = client.post("/api/medium/summon", json={"request": "write me a poem"}).json()

    assert body["outcome"] == "declined"
    assert body["reason"].startswith("The spirits only speak in pipes")


def test_the_request_is_trimmed(client: TestClient) -> None:
    provider = _script(client, "valid")

    client.post("/api/medium/summon", json={"request": f"   {DEMO}  \n"})

    assert provider.calls[0][0][0]["content"] == f"<request>{DEMO}</request>"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"request": ""},
        {"request": "   \n "},
        {"request": "x" * 1001},
        {"request": 5},
        {"request": DEMO, "surprise": True},
        {"request": DEMO, "exampleId": 3},
    ],
)
def test_a_badly_shaped_request_is_a_422(client: TestClient, body: dict[str, Any]) -> None:
    provider = _script(client, "valid")

    response = client.post("/api/medium/summon", json=body)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"
    assert provider.calls == []


def test_exactly_1000_characters_is_accepted(client: TestClient) -> None:
    response = client.post("/api/medium/summon", json={"request": "x" * 1000})

    assert response.status_code == 200


def test_a_provider_timeout_is_a_504(client: TestClient) -> None:
    _script(client, "timeout")

    response = client.post("/api/medium/summon", json={"request": DEMO})

    assert response.status_code == 504
    assert response.json()["error"]["code"] == "medium_timeout"


def test_a_provider_error_is_a_502_without_details(client: TestClient) -> None:
    _script(client, "error")

    response = client.post("/api/medium/summon", json={"request": DEMO})

    assert response.status_code == 502
    assert response.json() == {
        "error": {
            "code": "medium_error",
            "message": "The medium lost the connection to the other side.",
        }
    }


def test_no_provider_is_a_503(public_resolver: Any) -> None:
    env = {"PHANTOM_MEDIUM_PROVIDER": "off"}
    with TestClient(create_app(resolver=public_resolver, medium_env=env)) as client:
        response = client.post("/api/medium/summon", json={"request": DEMO})

    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "medium_unavailable"
    assert body["reason"] == "not_configured"


def test_a_summon_that_fails_the_checks_twice_is_a_failed_outcome(client: TestClient) -> None:
    provider = _script(client, "invalid", "invalid")

    response = client.post("/api/medium/summon", json={"request": DEMO})

    assert response.status_code == 200
    assert response.json() == {
        "outcome": "failed",
        "kind": "checks_failed",
        "message": (
            "The spirits could not agree on a pipe. Try naming the feeds and steps more plainly."
        ),
        "attempts": 2,
    }
    assert len(provider.calls) == 2


def test_the_failed_body_never_leaks_the_answer_or_the_problems(client: TestClient) -> None:
    _script(client, "invalid", "invalid")

    text = client.post("/api/medium/summon", json={"request": DEMO}).text

    for leak in ("unreadable", "schema", "bad", "nodes", "problems", "[", "issues"):
        assert leak not in text


def test_a_retry_that_succeeds_reports_two_attempts(client: TestClient) -> None:
    _script(client, "invalid", "valid")

    body = client.post("/api/medium/summon", json={"request": DEMO}).json()

    assert body["outcome"] == "pipe"
    assert body["attempts"] == 2


STATUS_KEYS = {"available", "reason", "provider", "maxRequestLength", "examples"}


def test_the_status_lists_the_examples_and_the_limit(client: TestClient) -> None:
    body = client.get("/api/medium/status").json()

    assert set(body) == STATUS_KEYS
    assert body["available"] is True
    assert body["reason"] is None
    assert body["maxRequestLength"] == 1000
    assert 3 <= len(body["examples"]) <= 5
    for example in body["examples"]:
        assert set(example) == {"id", "request"}
        assert 1 <= len(example["request"]) <= 1000


def test_the_examples_match_the_saved_answers(client: TestClient) -> None:
    saved = client.app.state.medium.saved  # type: ignore[attr-defined]

    body = client.get("/api/medium/status").json()

    assert body["examples"] == [{"id": s.id, "request": s.request} for s in saved]


def test_the_status_never_shows_models_regions_or_keys(public_resolver: Any) -> None:
    env = {
        "PHANTOM_MEDIUM_PROVIDER": "anthropic",
        "ANTHROPIC_API_KEY": "sk-test-key-123",
        "PHANTOM_MEDIUM_MODEL": "secret-model-name",
        "AWS_REGION": "us-secret-1",
    }
    with TestClient(create_app(resolver=public_resolver, medium_env=env)) as client:
        text = client.get("/api/medium/status").text

    for secret in ("sk-test-key-123", "secret-model-name", "us-secret-1"):
        assert secret not in text


def test_with_no_provider_the_status_says_not_configured(public_resolver: Any) -> None:
    with TestClient(
        create_app(resolver=public_resolver, medium_env={"PHANTOM_MEDIUM_PROVIDER": "off"})
    ) as client:
        body = client.get("/api/medium/status").json()

    assert body["available"] is False
    assert body["reason"] == "not_configured"
    assert body["provider"] == "none"
    assert len(body["examples"]) >= 3


def test_a_provider_without_credentials_reads_as_not_configured(public_resolver: Any) -> None:
    with TestClient(create_app(resolver=public_resolver, medium_env={})) as client:
        body = client.get("/api/medium/status").json()

    assert body["available"] is False
    assert body["reason"] == "not_configured"


def test_an_exhausted_daily_cap_reads_as_resting(public_resolver: Any) -> None:
    env = {**SCRIPT, "PHANTOM_MEDIUM_DAILY_CAP": "0"}
    with TestClient(create_app(resolver=public_resolver, medium_env=env)) as client:
        body = client.get("/api/medium/status").json()

    assert body["available"] is False
    assert body["reason"] == "resting"


def test_the_status_is_rate_limited_at_60_a_minute(client: TestClient) -> None:
    codes = [client.get("/api/medium/status").status_code for _ in range(61)]

    assert codes[:60] == [200] * 60
    assert codes[60] == 429


def test_the_6th_summon_in_a_minute_is_rate_limited_without_calling_the_provider(
    client: TestClient,
) -> None:
    provider = _script(client, *["valid"] * 5)

    codes = [
        client.post("/api/medium/summon", json={"request": DEMO}).status_code for _ in range(5)
    ]
    sixth = client.post("/api/medium/summon", json={"request": DEMO})

    assert codes == [200] * 5
    assert sixth.status_code == 429
    assert len(provider.calls) == 5


def test_a_rate_limited_response_says_when_to_try_again(client: TestClient) -> None:
    _script(client, *["valid"] * 5)
    for _ in range(5):
        client.post("/api/medium/summon", json={"request": DEMO})

    response = client.post("/api/medium/summon", json={"request": DEMO})

    body = response.json()
    assert body["error"]["code"] == "rate_limited"
    assert 1 <= body["retryAfterSeconds"] <= 60
    assert response.headers["retry-after"] == str(body["retryAfterSeconds"])


def test_errors_never_contain_provider_error_text(client: TestClient) -> None:
    for step in ("timeout", "error", "unavailable"):
        _script(client, step)
        text = client.post("/api/medium/summon", json={"request": DEMO}).text.lower()
        for leak in ("traceback", "exception", "anthropic", "bedrock", "boto", "http"):
            assert leak not in text
        # an outage makes the medium read as unreachable: start the next case healthy
        state = client.app.state  # type: ignore[attr-defined]
        state.medium = replace(state.medium, health=ProviderHealth())


def test_an_outage_shows_in_the_status_and_blocks_typed_requests(client: TestClient) -> None:
    provider = _script(client, "error", "valid")

    first = client.post("/api/medium/summon", json={"request": DEMO})
    status = client.get("/api/medium/status").json()
    second = client.post("/api/medium/summon", json={"request": DEMO})

    assert first.status_code == 502
    assert status["available"] is False and status["reason"] == "unreachable"
    assert second.status_code == 503
    assert second.json()["reason"] == "unreachable"
    assert "lost its way" in second.json()["error"]["message"]
    assert len(provider.calls) == 1


def test_an_unchanged_example_is_served_from_its_saved_answer_during_an_outage(
    client: TestClient,
) -> None:
    provider = _script(client, "error")
    example = client.get("/api/medium/status").json()["examples"][0]

    response = client.post(
        "/api/medium/summon", json={"request": example["request"], "exampleId": example["id"]}
    )

    assert response.status_code == 200
    assert response.json()["outcome"] == "pipe"
    assert response.json()["savedAnswer"] is True
    assert len(provider.calls) == 1


def test_an_oversized_example_id_is_rejected(client: TestClient) -> None:
    response = client.post("/api/medium/summon", json={"request": DEMO, "exampleId": "x" * 65})

    assert response.status_code == 422
