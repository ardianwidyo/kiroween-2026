"""Credentials and request text never leave the server (FR-026, FR-027)."""

from __future__ import annotations

import logging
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
AWS_SECRET = "aws-secret-do-not-leak-7788"
API_KEY = "sk-ant-do-not-leak-9911"
MARKER = "request-marker-do-not-store-4242"
ENV = {
    "PHANTOM_MEDIUM_PROVIDER": "scripted",
    "PHANTOM_MEDIUM_SCRIPT": "valid",
    "AWS_SECRET_ACCESS_KEY": AWS_SECRET,
    "ANTHROPIC_API_KEY": API_KEY,
}
REQUEST = f"Merge Hacker News and arXiv AI. {MARKER}"


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver, medium_env=ENV)) as c:
        yield c


def _use(client: TestClient, *steps: str) -> None:
    provider = ScriptedProvider.from_names(",".join(steps), {"valid": VALID})
    state = client.app.state  # type: ignore[attr-defined]
    state.medium = replace(state.medium, provider=provider, health=ProviderHealth())


def _assert_clean(response: Any) -> None:
    blob = response.text + str(dict(response.headers))
    for secret in (AWS_SECRET, API_KEY):
        assert secret not in blob


def test_no_response_contains_a_credential(client: TestClient) -> None:
    responses = [client.get("/api/medium/status")]
    for steps in (("valid",), ("decline",), ("invalid", "invalid"), ("timeout",), ("error",)):
        _use(client, *steps)
        responses.append(client.post("/api/medium/summon", json={"request": REQUEST}))
    _use(client, *["valid"] * 5)
    responses += [client.post("/api/medium/summon", json={"request": REQUEST}) for _ in range(6)]
    responses.append(client.post("/api/medium/summon", json={"request": ""}))

    assert {r.status_code for r in responses} >= {200, 422, 429, 502, 504}
    for response in responses:
        _assert_clean(response)


def test_the_request_text_is_never_logged(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.DEBUG):
        for steps in (("valid",), ("decline",), ("invalid", "invalid"), ("timeout",), ("error",)):
            _use(client, *steps)
            client.post("/api/medium/summon", json={"request": REQUEST})

    assert MARKER not in caplog.text
    for secret in (AWS_SECRET, API_KEY):
        assert secret not in caplog.text


def test_the_request_text_is_not_echoed_back(client: TestClient) -> None:
    for steps in (("decline",), ("invalid", "invalid"), ("error",)):
        _use(client, *steps)
        response = client.post("/api/medium/summon", json={"request": REQUEST})
        assert MARKER not in response.text
