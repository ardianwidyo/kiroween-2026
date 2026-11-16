import pytest

from engine.graph import CycleError, find_cycle, inputs_of, reachable_to_output, topo_order
from engine.schema_models import Pipe


def make_pipe(nodes, edges):
    return Pipe.model_validate(
        {
            "schemaVersion": 1,
            "id": "t",
            "name": "t",
            "description": "",
            "nodes": [
                {
                    "id": n,
                    "type": t,
                    "config": config_for(t),
                }
                for n, t in nodes
            ],
            "edges": [{"from": a, "to": b} for a, b in edges],
        }
    )


def config_for(node_type):
    if node_type.startswith("source"):
        return {"url": "https://x.test/"}
    return {"count": 1} if node_type == "limit" else {}


LINEAR = make_pipe(
    [("a", "source.feed"), ("b", "source.feed"), ("m", "merge"), ("o", "output")],
    [("b", "m"), ("a", "m"), ("m", "o")],
)


def test_inputs_of_keeps_edge_order():
    assert inputs_of(LINEAR, "m") == ["b", "a"]
    assert inputs_of(LINEAR, "a") == []


def test_topo_order_respects_edges():
    order = topo_order(LINEAR, {"a", "b", "m", "o"})
    assert order.index("a") < order.index("m") < order.index("o")
    assert order.index("b") < order.index("m")


def test_topo_order_is_deterministic_by_document_order():
    assert topo_order(LINEAR, {"a", "b", "m", "o"}) == ["a", "b", "m", "o"]


def test_reachable_to_output_excludes_dangling_nodes():
    p = make_pipe([("a", "source.feed"), ("d", "source.feed"), ("o", "output")], [("a", "o")])
    assert reachable_to_output(p) == {"a", "o"}


def test_find_cycle_returns_none_for_dag_and_ids_for_cycle():
    assert find_cycle(LINEAR) is None
    cyclic = make_pipe(
        [("x", "limit"), ("y", "limit"), ("o", "output")],
        [("x", "y"), ("y", "x"), ("y", "o")],
    )
    cycle = find_cycle(cyclic)
    assert cycle is not None and set(cycle) == {"x", "y"}


def test_topo_order_raises_on_cycle_and_never_loops():
    cyclic = make_pipe([("x", "limit"), ("y", "limit")], [("x", "y"), ("y", "x")])
    with pytest.raises(CycleError):
        topo_order(cyclic, {"x", "y"})
