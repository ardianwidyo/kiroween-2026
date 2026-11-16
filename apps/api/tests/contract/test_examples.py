import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from engine.validate import REPO_ROOT, load_schema

EXAMPLES_DIR = REPO_ROOT / "packages" / "pipe-schema" / "examples"
FILES = sorted(EXAMPLES_DIR.glob("*.json"))


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def test_there_are_exactly_three_examples():
    assert [f.stem for f in FILES] == [
        "graveyard-shift-ai-news",
        "restless-earth-ledger",
        "tremors-from-below",
    ]


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.stem)
def test_example_is_valid_and_well_formed(path):
    document = load(path)
    errors = list(Draft202012Validator(load_schema()).iter_errors(document))
    assert errors == [], [e.message for e in errors]
    assert document["example"] is True
    assert document["id"] == path.stem
    assert document["name"] and document["description"]


def test_examples_cover_every_source_format_and_operator():
    documents = [load(path) for path in FILES]
    nodes = [node for doc in documents for node in doc["nodes"]]
    types = {node["type"] for node in nodes}
    assert {"source.feed", "source.json", "source.csv"} <= types
    assert {"filter", "sort", "dedupe", "limit", "map", "merge", "output"} <= types

    filter_ops = {n["config"]["op"] for n in nodes if n["type"] == "filter"}
    assert filter_ops == {"contains", "regex", "dateBetween"}

    feed_urls = {n["config"]["url"] for n in nodes if n["type"] == "source.feed"}
    assert len(feed_urls) >= 2
    assert any("atom" in url for url in feed_urls)


def test_examples_only_use_public_https_sources():
    for path in FILES:
        for node in load(path)["nodes"]:
            if node["type"].startswith("source."):
                assert node["config"]["url"].startswith("https://")
