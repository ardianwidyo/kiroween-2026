import copy
import json

import pytest
from hypothesis import given
from hypothesis import strategies as st

from engine.validate import REPO_ROOT, validate_pipe

EXAMPLES = sorted((REPO_ROOT / "packages" / "pipe-schema" / "examples").glob("*.json"))


def base():
    """A valid pipe: source -> filter -> output."""
    return {
        "schemaVersion": 1,
        "id": "t",
        "name": "t",
        "description": "",
        "nodes": [
            {"id": "src", "type": "source.feed", "config": {"url": "https://x.test/feed"}},
            {
                "id": "flt",
                "type": "filter",
                "config": {"field": "title", "op": "contains", "value": "ai"},
            },
            {"id": "out", "type": "output", "config": {}},
        ],
        "edges": [{"from": "src", "to": "flt"}, {"from": "flt", "to": "out"}],
    }


def changed(mutate):
    doc = copy.deepcopy(base())
    mutate(doc)
    return doc


def codes(doc):
    return [issue.code for issue in validate_pipe(doc)]


def only(doc, code):
    matching = [i for i in validate_pipe(doc) if i.code == code]
    assert matching, f"no {code} issue in {validate_pipe(doc)}"
    return matching


def test_a_valid_pipe_has_no_issues():
    assert validate_pipe(base()) == []


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.stem)
def test_every_example_is_valid(path):
    assert validate_pipe(json.loads(path.read_text(encoding="utf-8"))) == []


def test_missing_nodes_is_a_schema_issue():
    assert "schema" in codes(changed(lambda d: d.pop("nodes")))


def test_unknown_schema_version_is_a_schema_issue():
    assert "schema" in codes(changed(lambda d: d.update(schemaVersion=2)))


def test_duplicate_node_ids():
    doc = changed(lambda d: d["nodes"].append({"id": "src", "type": "output", "config": {}}))
    assert only(doc, "duplicate_node")[0].node_id == "src"


def test_edge_to_a_missing_node():
    doc = changed(lambda d: d["edges"].append({"from": "flt", "to": "ghost"}))
    issue = only(doc, "unknown_node")[0]
    assert issue.node_id == "ghost" and issue.edge == ("flt", "ghost")


def test_duplicate_edge():
    doc = changed(lambda d: d["edges"].append({"from": "src", "to": "flt"}))
    assert only(doc, "duplicate_edge")[0].edge == ("src", "flt")


def test_self_loop():
    doc = changed(lambda d: d["edges"].append({"from": "flt", "to": "flt"}))
    assert only(doc, "self_loop")[0].node_id == "flt"


def test_cycle_message_lists_the_nodes():
    def make_cycle(d):
        d["nodes"].insert(1, {"id": "x", "type": "limit", "config": {"count": 1}})
        d["nodes"].insert(2, {"id": "y", "type": "limit", "config": {"count": 1}})
        d["edges"] += [{"from": "x", "to": "y"}, {"from": "y", "to": "x"}]

    message = only(changed(make_cycle), "cycle")[0].message
    assert "x" in message and "y" in message


@pytest.mark.parametrize(
    ("mutate", "node_id"),
    [
        (lambda d: d["edges"].remove({"from": "src", "to": "flt"}), "flt"),  # filter: 0 inputs
        (lambda d: d["edges"].append({"from": "src", "to": "out"}), "out"),  # output: 2 inputs
        (lambda d: d["edges"].append({"from": "flt", "to": "src"}), "src"),  # source with input
        (
            lambda d: (
                d["nodes"].insert(1, {"id": "m", "type": "merge", "config": {}}),
                d["edges"].append({"from": "src", "to": "m"}),
            ),
            "m",
        ),  # merge with one input
    ],
)
def test_wrong_number_of_inputs(mutate, node_id):
    issues = only(changed(mutate), "arity")
    assert node_id in [i.node_id for i in issues]


@pytest.mark.parametrize("extra_outputs", [-1, 1])
def test_exactly_one_output_node_is_required(extra_outputs):
    def mutate(d):
        if extra_outputs < 0:
            d["nodes"] = [n for n in d["nodes"] if n["type"] != "output"]
            d["edges"] = [e for e in d["edges"] if e["to"] != "out"]
        else:
            d["nodes"].append({"id": "out2", "type": "output", "config": {}})
            d["edges"].append({"from": "flt", "to": "out2"})

    assert "output_count" in codes(changed(mutate))


def regex_pipe(pattern):
    def mutate(d):
        d["nodes"][1]["config"] = {"field": "title", "op": "regex", "value": pattern}

    return changed(mutate)


def test_invalid_regex_names_the_node():
    issue = only(regex_pipe("(unclosed"), "invalid_regex")[0]
    assert issue.node_id == "flt"
    assert "b'" not in issue.message  # no bytes repr leaking from the RE2 binding
    assert "missing )" in issue.message


def test_regex_longer_than_500_characters_is_one_invalid_regex_issue():
    doc = regex_pipe("a" * 501)
    assert codes(doc) == ["invalid_regex"]


def test_valid_regex_is_accepted():
    assert validate_pipe(regex_pipe(r"\b(AI|LLM)\b")) == []


def date_pipe(**bounds):
    def mutate(d):
        d["nodes"][1]["config"] = {"field": "published", "op": "dateBetween", **bounds}

    return changed(mutate)


@pytest.mark.parametrize(
    "bounds",
    [
        {"from": "yesterday"},
        {"to": "-P1Y"},
        {"from": "2026-12-01T00:00:00Z", "to": "2026-11-01T00:00:00Z"},
        {"from": "-P1D", "to": "-P3D"},
    ],
)
def test_invalid_date_bounds(bounds):
    assert only(date_pipe(**bounds), "invalid_date")[0].node_id == "flt"


@pytest.mark.parametrize(
    "bounds",
    [{"from": "-P3D"}, {"to": "2026-11-01T00:00:00Z"}, {"from": "-P3D", "to": "-PT1H"}],
)
def test_valid_date_bounds(bounds):
    assert validate_pipe(date_pipe(**bounds)) == []


def test_dateBetween_without_any_bound_is_a_schema_issue():
    assert "schema" in codes(date_pipe())


def test_all_problems_are_reported_in_one_pass():
    def mutate(d):
        d["nodes"][1]["config"] = {"field": "title", "op": "regex", "value": "(bad"}
        d["nodes"].append({"id": "out2", "type": "output", "config": {}})
        d["edges"].append({"from": "flt", "to": "out2"})
        d["edges"].append({"from": "out", "to": "ghost"})

    assert {"invalid_regex", "output_count", "unknown_node"} <= set(codes(changed(mutate)))


def test_unknown_node_type_gives_a_readable_message_that_lists_allowed_types():
    def mutate(d):
        d["nodes"][1] = {"id": "flt", "type": "teleport", "config": {}}

    issues = [i for i in validate_pipe(changed(mutate)) if i.code == "schema"]
    assert len(issues) == 1
    message = issues[0].message
    assert "flt" in message and "teleport" in message and "filter" in message
    assert "not valid under any of the given schemas" not in message


def test_bad_setting_names_the_node_and_the_setting():
    def mutate(d):
        d["nodes"].insert(2, {"id": "lim", "type": "limit", "config": {"count": -1}})

    issues = [i for i in validate_pipe(changed(mutate)) if i.code == "schema"]
    assert len(issues) == 1
    assert issues[0].path == "/nodes/2/config/count" and "lim" in issues[0].message


def test_bad_map_operation_is_readable():
    def mutate(d):
        d["nodes"].insert(2, {"id": "mp", "type": "map", "config": {"ops": [{"explode": {}}]}})

    messages = [i.message for i in validate_pipe(changed(mutate)) if i.code == "schema"]
    assert messages and all("any of the given schemas" not in m for m in messages)


JSON = st.recursive(
    st.none() | st.booleans() | st.integers() | st.floats(allow_nan=False) | st.text(max_size=8),
    lambda inner: (
        st.lists(inner, max_size=3) | st.dictionaries(st.text(max_size=6), inner, max_size=4)
    ),
    max_leaves=12,
)


@given(JSON)
def test_validate_never_raises_on_any_json_value(document):
    assert isinstance(validate_pipe(document), list)


@given(st.fixed_dictionaries({"nodes": JSON, "edges": JSON, "schemaVersion": JSON, "id": JSON}))
def test_validate_never_raises_on_pipe_shaped_garbage(document):
    assert isinstance(validate_pipe(document), list)


def sources_pipe(count):
    def mutate(d):
        d["nodes"] = [
            {"id": f"s{i}", "type": "source.feed", "config": {"url": f"https://x.test/{i}"}}
            for i in range(count)
        ] + [
            {"id": "m", "type": "merge", "config": {}},
            {"id": "out", "type": "output", "config": {}},
        ]
        d["edges"] = [{"from": f"s{i}", "to": "m"} for i in range(count)] + [
            {"from": "m", "to": "out"}
        ]

    return changed(mutate)


def test_ten_sources_are_allowed():
    assert validate_pipe(sources_pipe(10)) == []


def test_more_than_ten_sources_is_rejected_with_a_clear_message():
    issue = only(sources_pipe(11), "too_many_sources")[0]
    assert "10" in issue.message and "11" in issue.message
