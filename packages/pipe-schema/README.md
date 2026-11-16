# pipe-schema

`pipe.schema.json` (JSON Schema 2020-12) is the single source of truth for the Phantom
Pipes pipe format. The engine, the editor, and the AI medium all read this one file.
Never copy its shape by hand.

## Node types

| Type | Inputs | Purpose |
|------|--------|---------|
| `source.feed` | 0 | Fetch an RSS or Atom feed |
| `source.json` | 0 | Fetch JSON and turn an array in it into items |
| `source.csv` | 0 | Fetch a CSV file (header row) and turn rows into items |
| `filter` | 1 | Keep items matching a rule: `contains`, `regex`, or `dateBetween` |
| `sort` | 1 | Order items by one field, `asc` or `desc` |
| `dedupe` | 1 | Drop items whose field value was already seen |
| `limit` | 1 | Keep the first N items (0 to 500) |
| `map` | 1 | `rename`, `copy`, `set`, or `remove` fields |
| `merge` | 2 or more | Combine inputs in order |
| `output` | 1 | The result; every pipe has exactly one |

Rules that JSON Schema cannot express (cycles, input counts, a single output node,
valid regex, `from` before `to`) are checked by `apps/api/engine/validate.py`.

## Regular expressions

`filter` with `op: "regex"` uses RE2. It runs in linear time, so a hostile pattern
cannot hang the server. RE2 has no backreferences and no lookaround. Matching ignores
case unless `caseSensitive` is `true`.

## Python models

`apps/api/engine/schema_models.py` is generated from this schema. Do not edit it.

```bash
uv run python -m engine.schema_check --write   # regenerate after changing the schema
uv run python -m engine.schema_check           # exit 1 if the models are stale
```

## Example pipes

`examples/` holds the three built-in pipes. Each must validate against the schema (a
contract test enforces this).
