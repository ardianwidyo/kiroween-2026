"""Build the medium's dependencies once, at server startup.

Fails fast: a bad catalog, a bad saved answer or an unknown provider name stops the
server instead of failing in front of a visitor.
"""

from __future__ import annotations

import json
from collections.abc import Mapping

from engine.validate import load_schema
from medium.budget import DailyBudget, cap_from_env
from medium.catalog import load_catalog
from medium.generation_schema import derive_generation_schema
from medium.health import ProviderHealth
from medium.prompt import build_system
from medium.providers import build_provider
from medium.saved import SavedAnswer, load_saved_answers
from medium.service import SummonDeps


def _canned_valid(saved: tuple[SavedAnswer, ...]) -> dict[str, str]:
    """The ``valid`` answer for the scripted provider: the first saved answer."""
    if not saved:
        return {}
    answer = saved[0].answer
    envelope = {"kind": "pipe", "pipe": answer.pipe, "leftOut": [], "reason": ""}
    return {"valid": json.dumps(envelope)}


def build_deps(env: Mapping[str, str]) -> SummonDeps:
    catalog = load_catalog()
    saved = load_saved_answers(catalog=catalog)
    schema = load_schema()
    provider = build_provider(
        env,
        _canned_valid(saved),
        system=build_system(schema, catalog, saved),
        schema=derive_generation_schema(schema),
    )
    return SummonDeps(
        provider=provider,
        catalog=catalog,
        saved=saved,
        budget=DailyBudget(cap_from_env(env)),
        health=ProviderHealth(),
    )
