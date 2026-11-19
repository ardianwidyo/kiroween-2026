"""Reshape the shared pipe schema for constrained decoding (research R2).

The result only *guides* the model. ``engine.validate`` on the full schema is still the
only judge of validity, so every dropped constraint is still enforced after the fact.

    python -m medium.generation_schema           # print the schema
    python -m medium.generation_schema --write   # refresh the committed snapshot
"""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any, Final

from engine.validate import load_schema

SNAPSHOT: Final = (
    Path(__file__).resolve().parents[1]
    / "tests"
    / "unit"
    / "medium"
    / "__snapshots__"
    / "generation_schema.json"
)

# Keywords constrained decoding does not support (the engine still enforces the rules).
_DROPPED: Final = frozenset(
    {
        "if", "then", "else", "pattern", "minLength", "maxLength", "minimum", "maximum",
        "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems", "maxProperties",
        "default", "examples", "$id", "$schema",
    }
)  # fmt: skip
# Free-form maps and flags the medium never needs to set.
_DROPPED_PROPERTIES: Final = frozenset({"extraPaths", "example"})


def _transform(node: Any, *, in_properties: bool = False) -> Any:
    if isinstance(node, list):
        return [_transform(item) for item in node]
    if not isinstance(node, dict):
        return node
    result: dict[str, Any] = {}
    for key, value in node.items():
        if not in_properties and key in _DROPPED:
            continue
        if in_properties and key in _DROPPED_PROPERTIES:
            continue
        name = "anyOf" if key == "oneOf" and not in_properties else key
        result[name] = _transform(value, in_properties=(key == "properties" and not in_properties))
    if "allOf" in result and all(not entry for entry in result["allOf"]):
        del result["allOf"]
    if "required" in result and isinstance(result.get("properties"), dict):
        result["required"] = [key for key in result["required"] if key in result["properties"]]
    if result.get("type") == "object":
        result.setdefault("required", [])
        result["additionalProperties"] = False
    return result


def derive_generation_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """The answer envelope as a JSON schema. Pure and deterministic; never changes its input."""
    source = copy.deepcopy(schema)
    definitions = _transform(source.pop("$defs", {}))
    definitions["Pipe"] = _transform(source)
    return {
        "type": "object",
        "additionalProperties": False,
        "description": (
            "Either a pipe, or a decline when the request is not something a pipe can do."
        ),
        "required": ["kind", "pipe", "leftOut", "reason"],
        "properties": {
            "kind": {"enum": ["pipe", "decline"]},
            "pipe": {
                "anyOf": [{"$ref": "#/$defs/Pipe"}, {"type": "null"}],
                "description": "The pipe when kind is 'pipe'; null when kind is 'decline'.",
            },
            "leftOut": {
                "type": "array",
                "items": {"type": "string"},
                "description": (
                    "Parts of the request that could not be built (at most 5 short notes)."
                ),
            },
            "reason": {
                "type": "string",
                "description": (
                    "When kind is 'decline': a short plain-language reason. Otherwise empty."
                ),
            },
        },
        "$defs": definitions,
    }


def main(argv: list[str]) -> int:
    text = json.dumps(derive_generation_schema(load_schema()), indent=2, sort_keys=True) + "\n"
    if "--write" in argv:
        SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
        SNAPSHOT.write_text(text, encoding="utf-8")
        print(f"wrote {SNAPSHOT}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
