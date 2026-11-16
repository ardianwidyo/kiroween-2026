from hypothesis import given

from engine.item import MISSING, get_field
from engine.operators.dedupe import dedupe_items
from tests.property.strategies import (
    dedupe_configs,
    ids,
    is_subsequence,
    item_lists,
    snapshot,
)


def norm_key(value):
    """Independent restatement of the spec: text is trimmed and case-folded."""
    if isinstance(value, str):
        return ("s", value.strip().casefold())
    if isinstance(value, bool):
        return ("b", value)
    if isinstance(value, int | float):
        return ("n", float(value))
    return ("o", repr(value))


@given(item_lists, dedupe_configs)
def test_dedupe_result_is_an_ordered_subset_and_leaves_the_input_alone(items, config):
    before = snapshot(items)
    result = dedupe_items(items, config)
    assert is_subsequence(result, items)
    assert snapshot(items) == before


@given(item_lists, dedupe_configs)
def test_dedupe_is_idempotent(items, config):
    once = dedupe_items(items, config)
    assert dedupe_items(once, config) == once


@given(item_lists, dedupe_configs)
def test_no_two_kept_items_share_a_key_and_the_first_of_each_key_is_kept(items, config):
    result = dedupe_items(items, config)
    kept_keys = [
        norm_key(get_field(i, config.field))
        for i in result
        if get_field(i, config.field) is not MISSING
    ]
    assert len(kept_keys) == len(set(kept_keys))

    first_by_key = {}
    for item in items:
        value = get_field(item, config.field)
        if value is not MISSING:
            first_by_key.setdefault(norm_key(value), id(item))
    assert set(first_by_key.values()) == {
        id(i) for i in result if get_field(i, config.field) is not MISSING
    }


@given(item_lists, dedupe_configs)
def test_items_missing_the_key_are_all_kept(items, config):
    result_ids = set(ids(dedupe_items(items, config)))
    for item in items:
        if get_field(item, config.field) is MISSING:
            assert id(item) in result_ids
