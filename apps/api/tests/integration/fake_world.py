"""Fake sources and a client wired to them, for tests of published pipes."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from engine.errors import HttpStatus
from engine.item import Item
from engine.source_types import SourceResult
from publish.service import PublishService
from server.main import create_app

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "publish"
OFF = {"PHANTOM_MEDIUM_PROVIDER": "off"}
HN = "https://hnrss.org/frontpage"
ARXIV = "https://rss.arxiv.org/atom/cs.AI"
NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)


class FakeWorld:
    """Fake sources: they count their calls and can be told to fail."""

    def __init__(self) -> None:
        self.calls: dict[str, int] = {HN: 0, ARXIV: 0}
        self.failing: set[str] = set()
        self.delay = 0.0

    def sources(self) -> dict[str, Any]:
        async def fetch(config: Any, _context: Any) -> SourceResult:
            self.calls[config.url] += 1
            await asyncio.sleep(self.delay)
            if config.url in self.failing:
                raise HttpStatus(404)
            stamp = NOW - timedelta(minutes=1 if config.url == HN else 2)
            return SourceResult(
                [Item(title=f"from {config.url}", link=f"{config.url}#1", published=stamp)]
            )

        return {"source.feed": fetch}


def client_with_world(resolver: Any, world: FakeWorld) -> Iterator[TestClient]:
    """A running app whose publish service reads from ``world``."""
    with TestClient(create_app(resolver=resolver, medium_env=OFF)) as client:
        deps = client.app.state.publish  # type: ignore[attr-defined]
        sources = world.sources()
        client.app.state.publish = replace(  # type: ignore[attr-defined]
            deps,
            sources=sources,
            service=PublishService(deps.store, deps.cache, sources, deps.context),
        )
        yield client


def publish_document(client: TestClient, pipe: dict[str, Any]) -> str:
    response = client.post("/api/published", json={"pipe": pipe})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def publish_fixture(client: TestClient, name: str = "pipe_two_sources.json") -> str:
    return publish_document(client, json.loads((FIXTURES / name).read_text(encoding="utf-8")))
