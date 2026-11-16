import json
from datetime import UTC, datetime

import feedparser
from hypothesis import given
from hypothesis import strategies as st

from engine.item import Item
from engine.normalize import MAX_ITEMS, cap_items, from_feed_entry, from_record
from engine.schema_models import FieldMap
from sources.csv_source import parse_csv

NOV16_0200 = datetime(2026, 11, 16, 2, 0, tzinfo=UTC)


def assert_standard_shape(item):
    assert isinstance(item, Item)
    assert isinstance(item.title, str) and isinstance(item.link, str)
    assert isinstance(item.summary, str)
    assert item.published is None or item.published.utcoffset().total_seconds() == 0


def test_rss_entries(fixtures_dir):
    parsed = feedparser.parse((fixtures_dir / "hn_frontpage.rss").read_bytes())
    items = [from_feed_entry(e) for e in parsed.entries]
    assert len(items) == 8
    first = items[0]
    assert first.title == "Show HN: A tiny LLM runtime in Rust"
    assert first.link == "https://example.org/stories/1"
    assert first.published == NOV16_0200
    assert "small runtime" in first.summary
    assert first.extra["comments"] == "https://news.example.org/item?id=1"
    for item in items:
        assert_standard_shape(item)


def test_atom_entries(fixtures_dir):
    parsed = feedparser.parse((fixtures_dir / "arxiv_cs_ai.atom").read_bytes())
    items = [from_feed_entry(e) for e in parsed.entries]
    assert len(items) == 5
    assert items[0].published == datetime(2026, 11, 16, 0, 0, tzinfo=UTC)
    assert items[0].extra["author"] == "A. Researcher"
    assert items[3].link == "https://example.org/stories/2"
    for item in items:
        assert_standard_shape(item)


def test_json_records_with_nested_paths_and_extra_paths(fixtures_dir):
    data = json.loads((fixtures_dir / "usgs_all_day.geojson").read_text())
    fields = FieldMap(title="properties.title", link="properties.url", published="properties.time")
    extra_paths = {"mag": "properties.mag", "place": "properties.place"}
    items = [from_record(r, fields, extra_paths) for r in data["features"]]
    assert len(items) == 6
    first = items[0]
    assert first.title == "M 4.6 - 12 km SW of Sitka, Alaska"
    assert first.link == "https://quakes.example.org/event/ak0001"
    assert first.published == NOV16_0200
    assert first.extra["mag"] == 4.6
    assert first.extra["place"] == "12 km SW of Sitka, Alaska"
    assert first.extra["id"] == "ak0001"
    assert "properties" not in first.extra
    for item in items:
        assert_standard_shape(item)


def test_csv_rows_with_default_mapping_and_aliases(fixtures_dir):
    rows = parse_csv((fixtures_dir / "usgs_all_week.csv").read_text(), ",")
    items = [from_record(r, FieldMap(title="place")) for r in rows]
    assert len(items) == 7
    first = items[0]
    assert first.title == "12 km SW of Sitka, Alaska"
    assert first.published == NOV16_0200  # "time" is an alias of published
    assert first.extra["mag"] == "4.6"
    assert first.extra["type"] == "earthquake"
    for item in items:
        assert_standard_shape(item)


def test_blank_csv_cells_become_missing_values(fixtures_dir):
    rows = parse_csv((fixtures_dir / "usgs_all_week.csv").read_text(), ",")
    assert rows[5]["mag"] is None


def test_default_aliases_are_case_insensitive():
    item = from_record({"URL": "https://x.test/", "Description": "d", "PubDate": "2026-11-16"})
    assert item.link == "https://x.test/" and item.summary == "d"
    assert item.published == datetime(2026, 11, 16, tzinfo=UTC)
    assert dict(item.extra) == {}


def test_unparseable_date_becomes_none_without_raising():
    assert from_record({"title": "t", "published": "not a date"}).published is None


def test_extra_path_that_does_not_exist_is_skipped():
    item = from_record({"a": 1}, None, {"x": "no.such.path"})
    assert "x" not in item.extra and item.extra["a"] == 1


def test_cap_keeps_first_500_and_flags_truncation():
    many = [Item(title=str(i)) for i in range(MAX_ITEMS + 1)]
    kept, truncated = cap_items(many)
    assert len(kept) == 500 and truncated is True
    assert kept[0].title == "0" and kept[-1].title == "499"


def test_cap_does_not_flag_exactly_500():
    kept, truncated = cap_items([Item() for _ in range(MAX_ITEMS)])
    assert len(kept) == 500 and truncated is False


JSON_SCALARS = st.one_of(
    st.none(), st.booleans(), st.integers(), st.floats(allow_nan=False), st.text()
)
JSON_VALUES = st.recursive(
    JSON_SCALARS,
    lambda inner: (
        st.lists(inner, max_size=3) | st.dictionaries(st.text(max_size=5), inner, max_size=3)
    ),
    max_leaves=8,
)


@given(
    st.dictionaries(st.text(max_size=8), JSON_VALUES, max_size=6),
    st.text(max_size=12),
)
def test_normalizing_arbitrary_records_never_raises(record, path):
    fields = FieldMap(title=path or None, published=path or None)
    item = from_record(record, fields, {"x": path})
    assert_standard_shape(item)
