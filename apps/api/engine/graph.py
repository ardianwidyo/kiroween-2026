"""Graph utilities. Pure: no I/O."""

from __future__ import annotations

import heapq
from collections import defaultdict
from collections.abc import Iterable

from engine.schema_models import Pipe


class CycleError(ValueError):
    """Raised when a graph that must be acyclic contains a cycle."""

    def __init__(self, node_ids: list[str]) -> None:
        self.node_ids = list(node_ids)
        super().__init__("cycle through nodes: " + ", ".join(self.node_ids))


def inputs_of(pipe: Pipe, node_id: str) -> list[str]:
    """Ids of the nodes feeding ``node_id``, in edge order."""
    return [edge.from_ for edge in pipe.edges if edge.to == node_id]


def _successors(node_ids: Iterable[str], edges: Iterable[tuple[str, str]]) -> dict[str, list[str]]:
    known = set(node_ids)
    result: dict[str, list[str]] = defaultdict(list)
    for source, target in edges:
        if source in known and target in known:
            result[source].append(target)
    return result


def find_cycle_in(node_ids: list[str], edges: list[tuple[str, str]]) -> list[str] | None:
    """Return the node ids of one cycle in the graph, or None when it is acyclic.

    Edges that mention an unknown node are ignored. Works on raw ids so that it can run
    on a pipe document that has not been fully validated yet.
    """
    successors = _successors(node_ids, edges)
    done: set[str] = set()
    for start in node_ids:
        if start in done:
            continue
        path: list[str] = [start]
        on_path = {start}
        stack = [iter(successors[start])]
        while stack:
            advanced = False
            for nxt in stack[-1]:
                if nxt in on_path:
                    return path[path.index(nxt) :]
                if nxt not in done:
                    path.append(nxt)
                    on_path.add(nxt)
                    stack.append(iter(successors[nxt]))
                    advanced = True
                    break
            if not advanced:
                finished = path.pop()
                on_path.discard(finished)
                done.add(finished)
                stack.pop()
    return None


def find_cycle(pipe: Pipe) -> list[str] | None:
    """Return the node ids of one cycle in ``pipe``, or None when it is acyclic."""
    return find_cycle_in(
        [node.id for node in pipe.nodes], [(edge.from_, edge.to) for edge in pipe.edges]
    )


def reachable_to_output(pipe: Pipe) -> set[str]:
    """Ids of the output node and every node that feeds it, directly or not."""
    reached: set[str] = set()
    pending = [node.id for node in pipe.nodes if node.type == "output"]
    while pending:
        node_id = pending.pop()
        if node_id in reached:
            continue
        reached.add(node_id)
        pending.extend(inputs_of(pipe, node_id))
    return reached


def topo_order(pipe: Pipe, subset: set[str]) -> list[str]:
    """Deterministic topological order of ``subset`` (ties broken by document order)."""
    position = {node.id: index for index, node in enumerate(pipe.nodes)}
    members = [node_id for node_id in position if node_id in subset]
    successors = _successors(members, [(edge.from_, edge.to) for edge in pipe.edges])
    indegree = {node_id: 0 for node_id in members}
    for node_id in members:
        for nxt in successors[node_id]:
            indegree[nxt] += 1
    ready = [position[node_id] for node_id in members if indegree[node_id] == 0]
    heapq.heapify(ready)
    by_position = {index: node_id for node_id, index in position.items()}
    order: list[str] = []
    while ready:
        node_id = by_position[heapq.heappop(ready)]
        order.append(node_id)
        for nxt in successors[node_id]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                heapq.heappush(ready, position[nxt])
    if len(order) < len(members):
        placed = set(order)
        raise CycleError([node_id for node_id in members if node_id not in placed])
    return order
