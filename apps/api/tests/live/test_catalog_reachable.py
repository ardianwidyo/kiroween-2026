"""Opt-in, uses the network: every catalog feed answers and yields items.

    uv run pytest -m live apps/api/tests/live/test_catalog_reachable.py

Run it before the demo: a catalog entry that has gone away would make a summoned pipe
open with a cursed source.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from medium.catalog import CatalogEntry, load_catalog
from server.main import create_app

pytestmark = [pytest.mark.live, pytest.mark.real_network]

JSON_FIELDS = {
    "title": "properties.title",
    "link": "properties.url",
    "published": "properties.time",
}


def _source(entry: CatalogEntry) -> dict[str, Any]:
    config: dict[str, Any] = {"url": entry.url}
    if entry.kind == "json":
        config.update({"itemsPath": "features", "fields": JSON_FIELDS})
    elif entry.kind == "csv":
        config["fields"] = {"title": "place"}
    return {"id": "src", "type": f"source.{entry.kind}", "label": "Catalog feed", "config": config}


def _pipe(entry: CatalogEntry) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "id": "catalog-check",
        "name": "Catalog check",
        "description": "Fetches one catalog feed.",
        "nodes": [_source(entry), {"id": "out", "type": "output", "config": {}}],
        "edges": [{"from": "src", "to": "out"}],
    }


@pytest.mark.parametrize("entry", load_catalog(), ids=lambda entry: entry.url)
def test_the_feed_answers_with_items(entry: CatalogEntry) -> None:
    with TestClient(create_app(medium_env={"PHANTOM_MEDIUM_PROVIDER": "off"})) as client:
        response = client.post("/api/pipes/run", json={"pipe": _pipe(entry)})

    assert response.status_code == 200
    report = response.json()["nodes"]["src"]
    assert report["status"] == "success", report.get("error")
    assert report["count"] >= 1
