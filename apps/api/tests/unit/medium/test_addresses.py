"""Address rule: source URLs come from the request or the catalog, nowhere else (FR-013)."""

from __future__ import annotations

from typing import Any

from medium.addresses import check_addresses, extract_urls, source_origins

CATALOG = frozenset({"https://hnrss.org/frontpage", "https://rss.arxiv.org/atom/cs.AI"})


def _pipe(*urls: str) -> dict[str, Any]:
    nodes = [
        {"id": f"s{i}", "type": "source.feed", "config": {"url": url}} for i, url in enumerate(urls)
    ]
    nodes.append({"id": "out", "type": "output", "config": {}})
    return {"nodes": nodes, "edges": []}


def test_extracts_urls_from_a_request() -> None:
    request = "Merge https://a.example/feed.xml and http://b.example/rss please"

    assert extract_urls(request) == {"https://a.example/feed.xml", "http://b.example/rss"}


def test_strips_trailing_punctuation() -> None:
    request = "Use (https://a.example/feed.xml), then https://b.example/x. Done!"

    assert extract_urls(request) == {"https://a.example/feed.xml", "https://b.example/x"}


def test_a_request_without_urls_gives_an_empty_set() -> None:
    assert extract_urls("space news from NASA") == frozenset()


def test_accepts_request_and_catalog_urls() -> None:
    request_urls = frozenset({"https://mine.example/feed.xml"})
    pipe = _pipe("https://mine.example/feed.xml", "https://hnrss.org/frontpage")

    assert check_addresses(pipe, request_urls, CATALOG) == []


def test_reports_an_unknown_address_on_its_node() -> None:
    pipe = _pipe("https://hnrss.org/frontpage", "https://made-up.example/feed.xml")

    issues = check_addresses(pipe, frozenset(), CATALOG)

    assert len(issues) == 1
    assert issues[0].code == "unknown_address"
    assert issues[0].node_id == "s1"
    assert issues[0].path == "config.url"
    assert "made-up.example" in issues[0].message


def test_matching_is_exact_not_by_host() -> None:
    pipe = _pipe("https://hnrss.org/frontpage?extra=1", "https://hnrss.org/newest")

    issues = check_addresses(pipe, frozenset(), CATALOG)

    assert [issue.node_id for issue in issues] == ["s0", "s1"]


def test_only_source_nodes_are_checked() -> None:
    pipe = {
        "nodes": [
            {
                "id": "f",
                "type": "filter",
                "config": {"field": "title", "op": "contains", "value": "https://x.example"},
            },
            {"id": "out", "type": "output", "config": {}},
        ],
        "edges": [],
    }

    assert check_addresses(pipe, frozenset(), CATALOG) == []


def test_malformed_nodes_do_not_crash_the_check() -> None:
    pipe = {
        "nodes": [
            "nope",
            {"id": "s", "type": "source.feed"},
            {"id": "t", "type": "source.csv", "config": 3},
        ]
    }

    issues = check_addresses(pipe, frozenset(), CATALOG)

    assert issues == []


def test_origins_say_where_each_source_address_came_from() -> None:
    request_urls = frozenset({"https://mine.example/feed.xml"})
    pipe = _pipe("https://mine.example/feed.xml", "https://hnrss.org/frontpage")

    assert source_origins(pipe, request_urls) == [
        {"nodeId": "s0", "origin": "request"},
        {"nodeId": "s1", "origin": "catalog"},
    ]
