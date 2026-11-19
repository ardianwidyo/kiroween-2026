"""The vetted feed catalog: the only addresses the medium may add on its own (FR-013a)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

DEFAULT_CATALOG_PATH: Final = Path(__file__).resolve().parent / "data" / "catalog.json"
KINDS: Final = ("feed", "json", "csv")
MIN_ENTRIES: Final = 15
MAX_ENTRIES: Final = 30
MAX_TEXT: Final = 200


class CatalogLoadError(RuntimeError):
    """The catalog file is missing, unreadable, or breaks a rule."""


@dataclass(frozen=True)
class CatalogEntry:
    url: str
    kind: str
    topic: str
    terms: str


def _text(entry: dict[str, Any], key: str, position: int) -> str:
    value = entry.get(key)
    if not isinstance(value, str) or not 1 <= len(value) <= MAX_TEXT:
        raise CatalogLoadError(f"Catalog entry #{position}: {key} must be 1-{MAX_TEXT} characters")
    return value


def _entry(raw: Any, position: int) -> CatalogEntry:
    if not isinstance(raw, dict):
        raise CatalogLoadError(f"Catalog entry #{position} must be an object")
    url = raw.get("url")
    if not isinstance(url, str) or not url.startswith("https://"):
        raise CatalogLoadError(f"Catalog entry #{position}: url must start with https://")
    kind = raw.get("kind")
    if kind not in KINDS:
        raise CatalogLoadError(f"Catalog entry #{position}: kind must be one of {', '.join(KINDS)}")
    return CatalogEntry(
        url=url, kind=kind, topic=_text(raw, "topic", position), terms=_text(raw, "terms", position)
    )


def load_catalog(path: Path | None = None) -> tuple[CatalogEntry, ...]:
    """Read and check the catalog. Fails fast: a bad catalog must stop the server."""
    path = path or DEFAULT_CATALOG_PATH
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise CatalogLoadError(f"Cannot read the feed catalog {path.name}: {exc}") from exc
    if not isinstance(raw, list):
        raise CatalogLoadError("The feed catalog must be a list of entries")
    if not MIN_ENTRIES <= len(raw) <= MAX_ENTRIES:
        raise CatalogLoadError(
            f"The feed catalog needs {MIN_ENTRIES}-{MAX_ENTRIES} entries, found {len(raw)}"
        )
    entries = tuple(_entry(item, index + 1) for index, item in enumerate(raw))
    urls = [entry.url for entry in entries]
    for url in urls:
        if urls.count(url) > 1:
            raise CatalogLoadError(f"The feed catalog has a duplicate url: {url}")
    return entries
