"""Generation schema: the shared pipe schema reshaped for constrained decoding."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from engine.validate import load_schema
from medium.generation_schema import derive_generation_schema

SNAPSHOT = Path(__file__).parent / "__snapshots__" / "generation_schema.json"
FORBIDDEN = {
    "oneOf", "if", "then", "else", "pattern", "minLength", "maxLength", "minimum", "maximum",
    "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems", "maxProperties", "default",
    "examples", "$id", "$schema",
}  # fmt: skip


def _walk(node: Any, path: str = "$"):  # type: ignore[no-untyped-def]
    yield path, node
    if isinstance(node, dict):
        for key, value in node.items():
            yield from _walk(value, f"{path}.{key}")
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from _walk(value, f"{path}[{index}]")


def test_contains_no_unsupported_keyword() -> None:
    schema = derive_generation_schema(load_schema())
    found = [
        path
        for path, node in _walk(schema)
        if isinstance(node, dict)
        and FORBIDDEN & set(node)
        # property *names* may collide with keywords (e.g. a config field called "pattern")
        and "properties" not in path.rsplit(".", 1)[-1]
    ]

    assert found == []


def test_every_object_is_closed_and_lists_its_required_keys() -> None:
    schema = derive_generation_schema(load_schema())

    for path, node in _walk(schema):
        if isinstance(node, dict) and node.get("type") == "object":
            assert node.get("additionalProperties") is False, path
            assert "required" in node, path


def test_free_form_maps_and_the_example_flag_are_removed() -> None:
    text = json.dumps(derive_generation_schema(load_schema()))

    assert "extraPaths" not in text
    assert '"example"' not in text


def test_the_envelope_offers_a_pipe_or_a_decline() -> None:
    schema = derive_generation_schema(load_schema())

    assert schema["type"] == "object"
    assert set(schema["properties"]) == {"kind", "pipe", "leftOut", "reason"}
    assert schema["properties"]["kind"]["enum"] == ["pipe", "decline"]
    assert set(schema["required"]) == {"kind", "pipe", "leftOut", "reason"}


def test_node_types_are_alternatives_not_exclusive_choices() -> None:
    nodes = derive_generation_schema(load_schema())["$defs"]["Pipe"]["properties"]["nodes"]

    assert "anyOf" in nodes["items"]
    assert len(nodes["items"]["anyOf"]) == 10


def test_is_deterministic() -> None:
    first = json.dumps(derive_generation_schema(load_schema()), sort_keys=True)
    second = json.dumps(derive_generation_schema(load_schema()), sort_keys=True)

    assert first == second


def test_does_not_change_its_input() -> None:
    schema = load_schema()
    before = json.dumps(schema, sort_keys=True)

    derive_generation_schema(schema)

    assert json.dumps(schema, sort_keys=True) == before


def test_matches_the_committed_snapshot() -> None:
    actual = derive_generation_schema(load_schema())

    expected = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    assert actual == expected, "regenerate with: uv run python -m medium.generation_schema --write"
