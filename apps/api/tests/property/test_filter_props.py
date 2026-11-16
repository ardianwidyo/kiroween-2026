from hypothesis import given
from hypothesis import strategies as st

from engine.item import MISSING, get_field
from engine.operators.filter import filter_items
from tests.property.strategies import (
    NOW,
    contains_configs,
    date_configs,
    filter_configs,
    ids,
    is_subsequence,
    item_lists,
    same_multiset,
    snapshot,
)


def run(items, config):
    return filter_items(items, config, now=NOW)


def negated(config):
    return config.model_copy(update={"negate": not config.negate})


@given(item_lists, filter_configs)
def test_filter_result_is_an_ordered_subset_of_the_input(items, config):
    result = run(items, config)
    assert len(result) <= len(items)
    assert is_subsequence(result, items)


@given(item_lists, filter_configs)
def test_filter_never_changes_items_or_the_input(items, config):
    before = snapshot(items)
    result = run(items, config)
    assert snapshot(items) == before
    assert all(any(r is i for i in items) for r in result)


@given(item_lists, filter_configs)
def test_filter_is_idempotent(items, config):
    once = run(items, config)
    assert run(once, config) == once


@given(item_lists, filter_configs)
def test_filter_and_its_negation_partition_items_that_have_the_field(items, config):
    kept = run(items, config) + run(items, negated(config))
    expected = [i for i in items if get_field(i, config.field) is not MISSING]
    assert same_multiset(kept, expected)


@given(item_lists, filter_configs, st.booleans())
def test_item_missing_the_field_is_never_kept(items, config, negate):
    config = config.model_copy(update={"negate": negate})
    kept = set(ids(run(items, config)))
    for item in items:
        if get_field(item, config.field) is MISSING:
            assert id(item) not in kept


@given(item_lists, contains_configs)
def test_contains_matches_are_actual_substring_matches(items, config):
    config = config.model_copy(update={"negate": False})
    for item in run(items, config):
        haystack = str(get_field(item, config.field))
        needle = config.value or ""
        if not config.caseSensitive:
            haystack, needle = haystack.casefold(), needle.casefold()
        assert needle in haystack


@given(item_lists, date_configs)
def test_date_filter_is_deterministic(items, config):
    assert run(items, config) == run(items, config)
