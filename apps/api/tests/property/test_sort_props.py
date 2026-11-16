from hypothesis import given

from engine.item import MISSING, get_field, sort_key
from engine.operators.sort import sort_items
from engine.schema_models import Direction
from tests.property.strategies import ids, item_lists, same_multiset, snapshot, sort_configs


@given(item_lists, sort_configs)
def test_sort_returns_a_permutation_without_mutating_the_input(items, config):
    before = snapshot(items)
    result = sort_items(items, config)
    assert same_multiset(result, items)
    assert snapshot(items) == before


@given(item_lists, sort_configs)
def test_sort_is_idempotent(items, config):
    once = sort_items(items, config)
    assert sort_items(once, config) == once


@given(item_lists, sort_configs)
def test_items_missing_the_field_form_a_suffix_in_input_order(items, config):
    result = sort_items(items, config)
    missing_in = [i for i in items if get_field(i, config.field) is MISSING]
    present_count = len(items) - len(missing_in)
    assert ids(result[present_count:]) == ids(missing_in)
    assert all(get_field(i, config.field) is not MISSING for i in result[:present_count])


@given(item_lists, sort_configs)
def test_sort_is_ordered_by_the_field(items, config):
    result = sort_items(items, config)
    keys = [
        sort_key(get_field(i, config.field))
        for i in result
        if get_field(i, config.field) is not MISSING
    ]
    expected = sorted(keys, reverse=config.direction.value == "desc")
    assert keys == expected


@given(item_lists, sort_configs)
def test_sort_is_stable_for_equal_keys(items, config):
    def groups(sequence):
        found = {}
        for item in sequence:
            value = get_field(item, config.field)
            if value is not MISSING:
                found.setdefault(sort_key(value), []).append(id(item))
        return found

    assert groups(sort_items(items, config)) == groups(items)


@given(item_lists, sort_configs)
def test_descending_is_the_reverse_of_ascending_when_keys_are_distinct(items, config):
    present = [
        get_field(i, config.field) for i in items if get_field(i, config.field) is not MISSING
    ]
    keys = [sort_key(v) for v in present]
    if len(set(keys)) != len(keys):
        return
    asc = sort_items(items, config.model_copy(update={"direction": Direction.asc}))
    desc = sort_items(items, config.model_copy(update={"direction": Direction.desc}))
    n = len(present)
    assert ids(desc[:n]) == list(reversed(ids(asc[:n])))
