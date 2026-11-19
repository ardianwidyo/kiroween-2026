"""Answer envelope parser: a pipe, a decline, or one `unreadable_answer` problem."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from engine.validate import ValidationIssue
from medium.envelope import DeclineAnswer, PipeAnswer, parse_answer

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "medium"


def _fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _pipe_envelope(**over: Any) -> str:
    return json.dumps({"kind": "pipe", "pipe": {"id": "x"}, "leftOut": [], **over})


def test_parses_a_pipe_answer() -> None:
    answer = parse_answer(_fixture("valid_answer.json"))

    assert isinstance(answer, PipeAnswer)
    assert answer.pipe["id"] == "ai-tech-news"
    assert answer.left_out == ()


def test_parses_a_decline_answer() -> None:
    answer = parse_answer(_fixture("decline.json"))

    assert isinstance(answer, DeclineAnswer)
    assert answer.reason.startswith("The spirits only speak in pipes")


def test_keeps_left_out_notes() -> None:
    answer = parse_answer(_pipe_envelope(leftOut=["Sending email is not possible."]))

    assert isinstance(answer, PipeAnswer)
    assert answer.left_out == ("Sending email is not possible.",)


def test_a_flat_envelope_may_carry_the_unused_fields() -> None:
    answer = parse_answer(_pipe_envelope(reason=""))

    assert isinstance(answer, PipeAnswer)


@pytest.mark.parametrize("reason", ["", "x" * 301])
def test_a_decline_reason_must_be_1_to_300_characters(reason: str) -> None:
    text = json.dumps({"kind": "decline", "reason": reason})

    assert isinstance(parse_answer(text), ValidationIssue)


def test_left_out_is_limited_to_5_notes_of_200_characters() -> None:
    assert isinstance(parse_answer(_pipe_envelope(leftOut=["a"] * 6)), ValidationIssue)
    assert isinstance(parse_answer(_pipe_envelope(leftOut=["a" * 201])), ValidationIssue)
    assert isinstance(parse_answer(_pipe_envelope(leftOut=["a" * 200] * 5)), PipeAnswer)


@pytest.mark.parametrize(
    "text",
    [
        _fixture("not_json.txt"),
        _fixture("truncated.txt"),
        "",
        "[]",
        "null",
        '"just a string"',
        '{"kind": "poem"}',
        '{"kind": "pipe"}',
        '{"kind": "pipe", "pipe": "nope"}',
        '{"kind": "pipe", "pipe": {}, "leftOut": "no"}',
        '{"kind": "pipe", "pipe": {}, "leftOut": [1]}',
        '{"kind": "decline"}',
        '{"kind": "pipe", "pipe": {}, "surprise": 1}',
    ],
)
def test_anything_unreadable_is_exactly_one_unreadable_problem(text: str) -> None:
    result = parse_answer(text)

    assert isinstance(result, ValidationIssue)
    assert result.code == "unreadable_answer"


def test_the_parser_never_raises_on_hostile_input() -> None:
    deeply_nested = "[" * 5000 + "]" * 5000

    assert isinstance(parse_answer(deeply_nested), ValidationIssue)
    assert isinstance(parse_answer("\x00\ud800"), ValidationIssue)
