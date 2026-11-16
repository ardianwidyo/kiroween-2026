from hypothesis import given
from hypothesis import strategies as st

from engine.operators.limit import limit_items
from engine.operators.merge import merge_items
from engine.schema_models import LimitConfig
from tests.property.strategies import ids, item_lists, snapshot


def limit(items, n):
    return limit_items(items, LimitConfig(count=n))


@given(item_lists, st.integers(0, 30))
def test_limit_keeps_a_prefix_of_the_right_length(items, n):
    result = limit(items, n)
    assert len(result) == min(n, len(items))
    assert ids(result) == ids(items)[: len(result)]


@given(item_lists, st.integers(0, 30), st.integers(0, 30))
def test_limiting_twice_equals_limiting_to_the_smaller_count(items, n, m):
    assert limit(limit(items, m), n) == limit(items, min(n, m))


@given(item_lists, st.integers(0, 30))
def test_limit_does_not_mutate_the_input(items, n):
    before = snapshot(items)
    limit(items, n)
    assert snapshot(items) == before


@given(item_lists, item_lists)
def test_merge_concatenates_in_input_order(a, b):
    result = merge_items([a, b])
    assert len(result) == len(a) + len(b)
    assert ids(result) == ids(a) + ids(b)


@given(item_lists)
def test_merging_with_an_empty_list_is_the_identity(a):
    assert merge_items([a, []]) == a
    assert merge_items([[], a]) == a


@given(item_lists, item_lists, item_lists)
def test_merge_of_three_keeps_all_items_in_order(a, b, c):
    assert ids(merge_items([a, b, c])) == ids(a) + ids(b) + ids(c)
