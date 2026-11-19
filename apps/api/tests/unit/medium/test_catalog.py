"""Catalog loader: the vetted feeds the medium may pick from (FR-013a)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from medium.catalog import CatalogEntry, CatalogLoadError, load_catalog


def _entry(index: int, **over: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "url": f"https://example.org/feed-{index}.xml",
        "kind": "feed",
        "topic": f"Topic {index}",
        "terms": "Public feed.",
    }
    return {**base, **over}


def _write(tmp_path: Path, entries: list[dict[str, Any]]) -> Path:
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(entries), encoding="utf-8")
    return path


def _valid(count: int = 15) -> list[dict[str, Any]]:
    return [_entry(i) for i in range(count)]


def test_loads_a_valid_catalog(tmp_path: Path) -> None:
    catalog = load_catalog(_write(tmp_path, _valid(15)))

    assert len(catalog) == 15
    assert catalog[0] == CatalogEntry(
        url="https://example.org/feed-0.xml", kind="feed", topic="Topic 0", terms="Public feed."
    )


def test_the_shipped_catalog_loads() -> None:
    catalog = load_catalog()

    assert 15 <= len(catalog) <= 30
    assert {entry.kind for entry in catalog} <= {"feed", "json", "csv"}


@pytest.mark.parametrize(
    ("override", "why"),
    [
        ({"url": "http://example.org/feed.xml"}, "https"),
        ({"kind": "atom"}, "kind"),
        ({"topic": ""}, "topic"),
        ({"topic": "x" * 201}, "topic"),
        ({"terms": ""}, "terms"),
        ({"terms": "x" * 201}, "terms"),
    ],
)
def test_rejects_an_invalid_entry(tmp_path: Path, override: dict[str, Any], why: str) -> None:
    entries = _valid(15)
    entries[3] = _entry(3, **override)

    with pytest.raises(CatalogLoadError) as caught:
        load_catalog(_write(tmp_path, entries))

    assert why in str(caught.value)


def test_rejects_a_duplicate_url(tmp_path: Path) -> None:
    entries = _valid(15)
    entries[4] = _entry(4, url=entries[0]["url"])

    with pytest.raises(CatalogLoadError, match="duplicate"):
        load_catalog(_write(tmp_path, entries))


@pytest.mark.parametrize("count", [14, 31])
def test_rejects_a_catalog_of_the_wrong_size(tmp_path: Path, count: int) -> None:
    with pytest.raises(CatalogLoadError, match="15"):
        load_catalog(_write(tmp_path, _valid(count)))


def test_rejects_a_file_that_is_not_a_list(tmp_path: Path) -> None:
    path = tmp_path / "catalog.json"
    path.write_text('{"url": "https://example.org"}', encoding="utf-8")

    with pytest.raises(CatalogLoadError):
        load_catalog(path)


def test_rejects_a_missing_file(tmp_path: Path) -> None:
    with pytest.raises(CatalogLoadError):
        load_catalog(tmp_path / "nope.json")
