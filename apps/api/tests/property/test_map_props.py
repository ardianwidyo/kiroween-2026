from hypothesis import given

from engine.item import MISSING, get_field
from engine.operators.map import map_items
from engine.schema_models import MapConfig
from tests.property.strategies import item_lists, map_configs, snapshot


def run(items, ops):
    return map_items(items, MapConfig.model_validate({"ops": ops}))


@given(item_lists, map_configs)
def test_map_keeps_count_and_never_mutates_the_input(items, config):
    before = snapshot(items)
    result = map_items(items, config)
    assert len(result) == len(items)
    assert snapshot(items) == before


@given(item_lists, map_configs)
def test_map_is_deterministic(items, config):
    assert map_items(items, config) == map_items(items, config)


@given(item_lists)
def test_rename_there_and_back_restores_items_when_the_target_was_absent(items):
    result = run(
        items, [{"rename": {"from": "a", "to": "zz"}}, {"rename": {"from": "zz", "to": "a"}}]
    )
    for original, restored in zip(items, result, strict=True):
        if get_field(original, "a") is MISSING:
            assert restored == original
        else:
            assert restored.extra["a"] == original.extra["a"]
            assert "zz" not in restored.extra


@given(item_lists)
def test_renaming_into_a_standard_field_sets_it(items):
    result = run(items, [{"rename": {"from": "a", "to": "title"}}])
    for original, mapped in zip(items, result, strict=True):
        value = get_field(original, "a")
        if value is not MISSING:
            assert mapped.title == str(value)
            assert "a" not in mapped.extra


@given(item_lists)
def test_removing_a_standard_field_resets_it(items):
    result = run(items, [{"remove": {"field": "title"}}, {"remove": {"field": "published"}}])
    assert all(i.title == "" and i.published is None for i in result)


@given(item_lists)
def test_set_writes_the_same_value_on_every_item(items):
    result = run(items, [{"set": {"field": "omen", "value": "tremor"}}])
    assert all(i.extra["omen"] == "tremor" for i in result)


@given(item_lists)
def test_copy_keeps_the_original_field(items):
    result = run(items, [{"copy": {"from": "a", "to": "a_copy"}}])
    for original, mapped in zip(items, result, strict=True):
        if get_field(original, "a") is not MISSING:
            assert mapped.extra["a"] == mapped.extra["a_copy"] == original.extra["a"]
