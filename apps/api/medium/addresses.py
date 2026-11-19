"""The address rule: a source URL must come from the request or the catalog (FR-013)."""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any, Final

from engine.validate import ValidationIssue

_URL: Final = re.compile(r"https?://[^\s<>\"']+")
_TRAILING: Final = ".,;:!?)]}"
SOURCE_TYPES: Final = frozenset({"source.feed", "source.json", "source.csv"})


def extract_urls(request: str) -> frozenset[str]:
    """Every http(s) address written in the request, without trailing punctuation."""
    return frozenset(match.rstrip(_TRAILING) for match in _URL.findall(request))


def _sources(pipe: Mapping[str, Any]) -> list[tuple[str, str]]:
    """(node id, url) for each well-formed source node."""
    nodes = pipe.get("nodes")
    found: list[tuple[str, str]] = []
    for node in nodes if isinstance(nodes, list) else []:
        if not isinstance(node, dict) or node.get("type") not in SOURCE_TYPES:
            continue
        config = node.get("config")
        url = config.get("url") if isinstance(config, dict) else None
        if isinstance(node.get("id"), str) and isinstance(url, str):
            found.append((node["id"], url))
    return found


def check_addresses(
    pipe: Mapping[str, Any], request_urls: frozenset[str], catalog_urls: frozenset[str]
) -> list[ValidationIssue]:
    allowed = request_urls | catalog_urls
    return [
        ValidationIssue(
            "unknown_address",
            f"Node '{node_id}' uses '{url}', which is in neither the request nor the feed catalog",
            node_id=node_id,
            path="config.url",
        )
        for node_id, url in _sources(pipe)
        if url not in allowed
    ]


def source_origins(pipe: Mapping[str, Any], request_urls: frozenset[str]) -> list[dict[str, str]]:
    return [
        {"nodeId": node_id, "origin": "request" if url in request_urls else "catalog"}
        for node_id, url in _sources(pipe)
    ]
