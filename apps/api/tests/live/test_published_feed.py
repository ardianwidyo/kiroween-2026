"""The three example pipes, published and read as feeds over the real network (SC-002).

Opt in with ``-m live``. No mocks: the example sources are fetched for real, so a source that is
down on the day shows up as a skipped example rather than a false failure of the feed.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from collections.abc import Iterator
from typing import Any

import feedparser
import pytest
from fastapi.testclient import TestClient

from server.main import create_app

pytestmark = pytest.mark.live
OFF = {"PHANTOM_MEDIUM_PROVIDER": "off"}


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(medium_env=OFF)) as c:
        yield c


def _example_pipes(client: TestClient) -> list[dict[str, Any]]:
    examples = client.app.state.examples  # type: ignore[attr-defined]
    return [dict(document) for document in examples.values()]


def test_each_example_publishes_and_both_feeds_carry_the_same_items(client: TestClient) -> None:
    examples = _example_pipes(client)
    assert len(examples) == 3

    for pipe in examples:
        created = client.post("/api/published", json={"pipe": pipe})
        assert created.status_code == 201, created.text
        pipe_id = created.json()["id"]

        as_json = client.get(f"/p/{pipe_id}.json")
        as_rss = client.get(f"/p/{pipe_id}.rss")
        if as_json.status_code == 503:
            pytest.skip(f"every source of {pipe['id']} is down right now")

        assert as_json.status_code == as_rss.status_code == 200
        parsed = feedparser.parse(as_rss.content)
        assert not parsed.bozo, f"{pipe['id']}: {parsed.get('bozo_exception')}"
        json_titles = [item["title"] or "(untitled)" for item in as_json.json()["items"]]
        rss_titles = [
            e.findtext("title") for e in ET.fromstring(as_rss.content).findall("channel/item")
        ]
        assert json_titles == rss_titles
        assert as_json.json()["itemCount"] == len(rss_titles)
