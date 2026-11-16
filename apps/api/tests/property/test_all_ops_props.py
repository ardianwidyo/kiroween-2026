"""Every registered operator is deterministic and never mutates its inputs (FR-017)."""

from hypothesis import given
from hypothesis import strategies as st

from engine.operators import OPERATORS
from engine.source_types import RunContext
from tests.property import strategies as s

CONFIGS = {
    "filter": s.filter_configs,
    "sort": s.sort_configs,
    "dedupe": s.dedupe_configs,
    "limit": s.limit_configs,
    "map": s.map_configs,
    "merge": s.merge_configs,
    "output": st.none(),
}
CTX = RunContext(now=s.NOW)


def test_every_operator_has_a_config_strategy():
    assert set(OPERATORS) == set(CONFIGS)


@given(st.data())
def test_operators_are_deterministic_and_do_not_mutate_inputs(data):
    name = data.draw(st.sampled_from(sorted(OPERATORS)))
    config = data.draw(CONFIGS[name])
    arity = 2 if name == "merge" else 1
    inputs = [data.draw(s.item_lists) for _ in range(arity)]
    before = [s.snapshot(i) for i in inputs]

    first = OPERATORS[name](inputs, config, CTX)
    second = OPERATORS[name](inputs, config, CTX)

    assert first == second
    assert [s.snapshot(i) for i in inputs] == before
