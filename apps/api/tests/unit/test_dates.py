import time
from datetime import UTC, datetime, timedelta, timezone

import pytest

from engine.dates import normalize_date, parse_bound

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)


def test_iso_with_offset_converts_to_utc():
    assert normalize_date("2026-11-16T10:00:00+07:00") == NOW


def test_iso_with_z_suffix():
    assert normalize_date("2026-11-16T03:00:00Z") == NOW


def test_rfc822():
    assert normalize_date("Mon, 16 Nov 2026 03:00:00 GMT") == NOW


def test_naive_datetime_is_treated_as_utc():
    assert normalize_date(datetime(2026, 11, 16, 3, 0)) == NOW


def test_aware_datetime_converted():
    wib = timezone(timedelta(hours=7))
    assert normalize_date(datetime(2026, 11, 16, 10, 0, tzinfo=wib)) == NOW


def test_struct_time():
    assert normalize_date(time.struct_time((2026, 11, 16, 3, 0, 0, 0, 320, 0))) == NOW


def test_epoch_seconds_and_milliseconds_are_the_same_instant():
    assert normalize_date(1763262000) == normalize_date(1763262000000)
    assert normalize_date("1763262000") == normalize_date(1763262000)


@pytest.mark.parametrize(
    "bad", ["not a date", "", "12", None, True, [], {}, float("nan"), "99999-99-99"]
)
def test_garbage_returns_none_and_never_raises(bad):
    assert normalize_date(bad) is None


def test_result_is_always_utc():
    result = normalize_date("2026-11-16T10:00:00+07:00")
    assert result is not None and result.utcoffset() == timedelta(0)


def test_relative_bound_subtracts_duration():
    assert parse_bound("-P3D", NOW) == NOW - timedelta(days=3)
    assert parse_bound("-PT12H", NOW) == NOW - timedelta(hours=12)
    assert parse_bound("-P1W", NOW) == NOW - timedelta(weeks=1)


def test_absolute_bound():
    assert parse_bound("2026-11-01T00:00:00Z", NOW) == datetime(2026, 11, 1, tzinfo=UTC)


@pytest.mark.parametrize("bad", ["", "yesterday", "-P", "-P3X", "-P1Y"])
def test_invalid_bound_raises_value_error(bad):
    with pytest.raises(ValueError):
        parse_bound(bad, NOW)
