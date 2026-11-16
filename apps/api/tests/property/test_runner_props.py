import asyncio
from datetime import UTC, datetime

from hypothesis import given
from hypothesis import strategies as st

from engine.errors import FetchTimeout, HttpStatus, ParseError
from engine.runner import PREVIEW_SIZE, run_pipe
from engine.schema_models import Pipe
from engine.source_types import SourceResult
from tests.property import strategies as s

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)

OPERATOR_CONFIGS = {
    "filter": s.filter_configs,
    "sort": s.sort_configs,
    "dedupe": s.dedupe_configs,
    "limit": s.limit_configs,
    "map": s.map_configs,
}

FAILURES = [HttpStatus(500), ParseError(), FetchTimeout(), RuntimeError("boom"), ValueError("x")]


def dump(config):
    return config.model_dump(mode="json", by_alias=True, exclude_unset=True)


@st.composite
def scenarios(draw):
    source_count = draw(st.integers(1, 3))
    behaviours = {
        f"https://s{i}.test/": draw(
            st.one_of(
                s.item_lists.map(lambda items: ("ok", items)),
                st.sampled_from(FAILURES).map(lambda e: ("fail", e)),
            )
        )
        for i in range(source_count)
    }
    nodes = [
        {"id": f"s{i}", "type": "source.feed", "config": {"url": url}}
        for i, url in enumerate(behaviours)
    ]
    edges = []
    previous = "s0"
    if source_count > 1:
        nodes.append({"id": "merge", "type": "merge", "config": {}})
        edges += [(f"s{i}", "merge") for i in range(source_count)]
        previous = "merge"
    for index in range(draw(st.integers(0, 4))):
        kind = draw(st.sampled_from(sorted(OPERATOR_CONFIGS)))
        config = dump(draw(OPERATOR_CONFIGS[kind]))
        nodes.append({"id": f"op{index}", "type": kind, "config": config})
        edges.append((previous, f"op{index}"))
        previous = f"op{index}"
    nodes.append({"id": "out", "type": "output", "config": {}})
    edges.append((previous, "out"))
    pipe = Pipe.model_validate(
        {
            "schemaVersion": 1,
            "id": "p",
            "name": "p",
            "nodes": nodes,
            "edges": [{"from": a, "to": b} for a, b in edges],
        }
    )
    return pipe, behaviours


@given(scenarios())
def test_a_run_never_raises_and_reports_every_node_consistently(scenario):
    pipe, behaviours = scenario

    async def fetch(config, _context):
        kind, payload = behaviours[config.url]
        if kind == "fail":
            raise payload
        return SourceResult(list(payload))

    result = asyncio.run(run_pipe(pipe, sources={"source.feed": fetch}, context=None, now=NOW))

    assert set(result.nodes) == {node.id for node in pipe.nodes}
    for report in result.nodes.values():
        assert len(report.preview) <= PREVIEW_SIZE
        assert report.count >= len(report.preview)
        assert report.status in {"success", "error", "skipped"}
        assert (report.error is not None) == (report.status == "error")
    assert result.nodes["out"].count == len(result.output)
