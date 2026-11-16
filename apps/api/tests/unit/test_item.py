from datetime import UTC, datetime

import pytest

from engine.item import MISSING, Item, get_field, sort_key, to_json, with_field, without_field


def test_standard_field_takes_precedence_over_extra_key():
    item = Item(title="real", extra={"title": "shadow"})
    assert get_field(item, "title") == "real"


def test_absent_extra_key_is_missing_but_empty_string_extra_is_present():
    item = Item(extra={"note": ""})
    assert get_field(item, "note") == ""
    assert get_field(item, "other") is MISSING


def test_standard_field_with_empty_value_is_missing():
    item = Item()
    for name in ("title", "link", "summary", "published"):
        assert get_field(item, name) is MISSING


def test_null_extra_value_is_missing():
    assert get_field(Item(extra={"k": None}), "k") is MISSING


def test_with_field_returns_new_item_and_leaves_original_unchanged():
    original = Item(title="a", extra={"x": 1})
    changed = with_field(with_field(original, "title", "b"), "y", 2)
    assert original.title == "a" and "y" not in original.extra
    assert changed.title == "b" and changed.extra == {"x": 1, "y": 2}


def test_without_field_resets_standard_field_and_removes_extra_key():
    item = Item(title="a", published=datetime(2026, 1, 1, tzinfo=UTC), extra={"x": 1})
    cleared = without_field(without_field(without_field(item, "title"), "published"), "x")
    assert cleared.title == "" and cleared.published is None and "x" not in cleared.extra
    assert item.title == "a" and item.extra == {"x": 1}


def test_extra_is_read_only():
    item = Item(extra={"x": 1})
    with pytest.raises(TypeError):
        item.extra["y"] = 2  # type: ignore[index]


def test_sort_key_ranks_types():
    d = datetime(2026, 1, 1, tzinfo=UTC)
    assert sort_key(d) < sort_key(1) < sort_key("a") < sort_key(True)


def test_sort_key_numeric_strings_compare_as_numbers():
    assert sort_key("4.2") == sort_key(4.2)
    assert sort_key(" 10 ") > sort_key("9")


def test_sort_key_underscored_digits_and_nan_stay_text():
    assert sort_key("1_000")[0] == sort_key("abc")[0]
    assert sort_key("nan")[0] == sort_key("abc")[0]


def test_sort_key_text_is_case_insensitive():
    assert sort_key("Apple") == sort_key("apple")


def test_to_json_serializes_published_as_utc_z():
    item = Item(
        title="t",
        link="l",
        summary="s",
        published=datetime(2026, 11, 16, 3, 0, tzinfo=UTC),
        extra={"m": 4.2},
    )
    assert to_json(item) == {
        "title": "t",
        "link": "l",
        "published": "2026-11-16T03:00:00Z",
        "summary": "s",
        "extra": {"m": 4.2},
    }
    assert to_json(Item())["published"] is None
