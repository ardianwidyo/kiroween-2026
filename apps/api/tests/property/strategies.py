"""Hypothesis strategies shared by the operator property tests."""

from __future__ import annotations

import copy
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from hypothesis import strategies as st

from engine.item import Item, to_json
from engine.schema_models import (
    DedupeConfig,
    FilterConfig,
    LimitConfig,
    MapConfig,
    MergeConfig,
    SortConfig,
)

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)

FIELD_NAMES = ["title", "link", "published", "summary", "a", "b", "mag", "place"]
EXTRA_KEYS = ["a", "b", "mag", "place"]

texts = st.text(max_size=20)
dates = st.datetimes(
    min_value=datetime(2000, 1, 1), max_value=datetime(2030, 1, 1), timezones=st.just(UTC)
)
extra_values = st.one_of(
    st.text(max_size=12),
    st.integers(-1000, 1000),
    st.floats(allow_nan=False, allow_infinity=False, width=32),
    st.booleans(),
    st.none(),
)
extras = st.dictionaries(st.sampled_from(EXTRA_KEYS), extra_values, max_size=4)

items = st.builds(
    Item,
    title=texts,
    link=texts,
    published=st.none() | dates,
    summary=texts,
    extra=extras,
)
item_lists = st.lists(items, max_size=15)
field_names = st.sampled_from(FIELD_NAMES)

# --- configs -----------------------------------------------------------------------

_BOUNDS = st.sampled_from(
    ["2005-01-01T00:00:00Z", "2015-06-01T00:00:00Z", "2026-11-01T00:00:00Z", "-P3D", "-PT12H"]
)

contains_configs = st.builds(
    lambda field, value, cs, neg: FilterConfig.model_validate(
        {"field": field, "op": "contains", "value": value, "caseSensitive": cs, "negate": neg}
    ),
    field_names,
    st.text(max_size=3),
    st.booleans(),
    st.booleans(),
)
regex_configs = st.builds(
    lambda field, value, cs, neg: FilterConfig.model_validate(
        {"field": field, "op": "regex", "value": value, "caseSensitive": cs, "negate": neg}
    ),
    field_names,
    st.sampled_from(["a", "^b", "[0-9]+", "x|y", "e$", "."]),
    st.booleans(),
    st.booleans(),
)
date_configs = st.builds(
    lambda field, lo, hi, neg: FilterConfig.model_validate(
        {
            "field": field,
            "op": "dateBetween",
            **({"from": lo} if lo else {}),
            **({"to": hi} if hi else {}),
            "negate": neg,
        }
    ),
    field_names,
    st.none() | _BOUNDS,
    st.none() | st.just("2030-01-01T00:00:00Z"),
    st.booleans(),
).filter(lambda c: c.from_ is not None or c.to is not None)

filter_configs = st.one_of(contains_configs, regex_configs, date_configs)
sort_configs = st.builds(
    lambda field, direction: SortConfig.model_validate({"field": field, "direction": direction}),
    field_names,
    st.sampled_from(["asc", "desc"]),
)
dedupe_configs = st.builds(lambda field: DedupeConfig(field=field), field_names)
limit_configs = st.builds(lambda n: LimitConfig(count=n), st.integers(0, 20))

_map_op = st.one_of(
    st.builds(lambda a, b: {"rename": {"from": a, "to": b}}, field_names, field_names),
    st.builds(lambda a, b: {"copy": {"from": a, "to": b}}, field_names, field_names),
    st.builds(
        lambda f, v: {"set": {"field": f, "value": v}},
        field_names,
        st.one_of(st.text(max_size=5), st.integers(-5, 5), st.booleans(), st.none()),
    ),
    st.builds(lambda f: {"remove": {"field": f}}, field_names),
)
map_configs = st.builds(
    lambda ops: MapConfig.model_validate({"ops": ops}), st.lists(_map_op, min_size=1, max_size=4)
)
merge_configs = st.just(MergeConfig())

# --- helpers -----------------------------------------------------------------------


def snapshot(items_: list[Item]) -> list[dict[str, Any]]:
    """A deep, comparable copy of a list of items (used to prove inputs are not mutated)."""
    return copy.deepcopy([to_json(item) for item in items_])


def ids(items_: list[Item]) -> list[int]:
    return [id(item) for item in items_]


def same_multiset(left: list[Item], right: list[Item]) -> bool:
    return Counter(ids(left)) == Counter(ids(right))


def is_subsequence(sub: list[Item], full: list[Item]) -> bool:
    """True when ``sub`` is ``full`` with some items removed (same objects, same order)."""
    position = 0
    full_ids = ids(full)
    for item_id in ids(sub):
        try:
            position = full_ids.index(item_id, position) + 1
        except ValueError:
            return False
    return True
