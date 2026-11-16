# Data Model: Phantom Pipes Pipeline Engine

The entities come from [spec.md § Key Entities](spec.md#key-entities-include-if-feature-involves-data).
The wire shape of the pipe document is specified in
[contracts/pipe-document.md](contracts/pipe-document.md), and the run result in
[contracts/http-api.md](contracts/http-api.md).

## Pipe

| Field | Type | Rules |
|-------|------|-------|
| `schemaVersion` | integer | Must be `1` |
| `id` | string | Slug, `^[a-z0-9][a-z0-9-]{0,63}$` |
| `name` | string | 1–80 chars |
| `description` | string | 0–500 chars |
| `example` | boolean | `true` only for seed pipes |
| `nodes` | Node[] | 1–50 items; `id`s unique |
| `edges` | Edge[] | 0–100 items |

## Node

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | `^[A-Za-z][A-Za-z0-9_-]{0,39}$`, unique within the pipe |
| `type` | enum | `source.feed`, `source.json`, `source.csv`, `filter`, `sort`, `dedupe`, `limit`, `map`, `merge`, `output` |
| `label` | string? | 0–60 chars; display only, used in error messages if present |
| `config` | object | Shape depends on `type` (below); unknown keys rejected |

### Input arity (number of inputs)

| Node type | Inputs |
|-----------|--------|
| `source.*` | exactly 0 |
| `merge` | ≥ 2 |
| `filter`, `sort`, `dedupe`, `limit`, `map`, `output` | exactly 1 |

### Node configs

**`source.feed`**: `{ url }`
**`source.json`**:
```
{ url,
  itemsPath?,                                 // dotted path to the array; omitted = root must be an array
  fields?: { title?, link?, published?, summary? },   // dotted paths into each record
  extraPaths?: { <name>: <dotted path> } }            // ≤ 20 entries; lifts nested values into flat extra fields
```
**`source.csv`**:
```
{ url,
  delimiter? = ",",
  fields?: { title?, link?, published?, summary? } }   // column names
```
- Default field mapping for JSON and CSV: a column or key with the same name as the
  standard field (case-insensitive). Common aliases are also accepted: `url` → link,
  `date`/`time`/`pubDate` → published, `description` → summary.
- Every other top-level key or column becomes an extra field. For JSON records, nested
  objects are kept as-is, as JSON values.

**`filter`**:
```
{ field,
  op: "contains" | "regex" | "dateBetween",
  value?,                 // string; required for contains/regex
  from?, to?,             // ISO 8601 datetime or relative duration ("-P3D"); dateBetween only, at least one required
  caseSensitive? = false,
  negate? = false }
```
**`sort`**: `{ field, direction: "asc" | "desc" }`
**`dedupe`**: `{ field }`
**`limit`**: `{ count }`. Integer, 0 ≤ count ≤ 500.
**`map`**:
```
{ ops: [
    { rename: { from, to } }
  | { copy:   { from, to } }
  | { set:    { field, value } }   // value: string | number | boolean | null
  | { remove: { field } }
  ] }   // 1–20 ops
```
**`merge`**: `{}` (inputs are taken in edge order)
**`output`**: `{}`

## Edge

| Field | Type | Rules |
|-------|------|-------|
| `from` | string | Must be an existing node `id` |
| `to` | string | Must be an existing node `id`, ≠ `from` |

- The order of edges into a `merge` node defines its input order.
- Duplicate edges (same `from` and `to`) are rejected.

## Item (runtime, immutable)

| Field | Type | Notes |
|-------|------|-------|
| `title` | string | `""` if missing |
| `link` | string | `""` if missing |
| `published` | datetime (UTC) \| null | Serialized as ISO 8601 `…Z` |
| `summary` | string | `""` if missing; HTML is kept as text and never rendered by the engine |
| `extra` | map<string, JSON> | Flat keys; read-only |

**Field lookup**: `field` names in operator settings resolve to the standard field
first, otherwise to a key in `extra`.

A field counts as *missing* when:
- it is an `extra` key that is absent, or
- it is a standard field holding its empty value (`""` for text, `null` for
  `published`).

An `extra` key whose value is `""` is present, not missing.

**Value comparison** (sort, dedupe): a string that parses as a finite number after
trimming is treated as that number. This lets CSV columns such as `mag` compare
numerically.

**`map` rules**:
- Renaming *into* a standard field sets that standard field.
- Renaming *from* a standard field resets it to its empty value (`""` or `null`).
- `remove` on a standard field also resets it.
- Operations never change the count or order of items.

## Run Result

| Field | Type | Notes |
|-------|------|-------|
| `output` | Item[] | Items reaching the output node, or `[]` |
| `nodes` | map<nodeId, NodeReport> | One entry per node in the pipe |
| `durationMs` | integer | Wall time of the run |
| `startedAt` | datetime | Also the "now" used by relative date bounds |

## Node Report

| Field | Type | Notes |
|-------|------|-------|
| `status` | `"success"` \| `"error"` \| `"skipped"` | `skipped` = not connected to output |
| `count` | integer | Items this node produced (0 for error/skipped) |
| `preview` | Item[] | First ≤ 5 items |
| `error` | NodeError? | Present only when `status = error` |
| `warnings` | string[] | For example, "Feed was partly malformed; 12 items recovered" |
| `truncated` | boolean | Source exceeded 500 items |
| `upstreamErrors` | nodeId[] | Failed nodes upstream of this one, collected transitively. The list is sorted and de-duplicated, so the failed root sources appear on every node downstream of them, up to the output |
| `durationMs` | integer | |

**NodeError**: `{ code, message, hint }`.
- `code` is one of `fetch_failed`, `http_status`, `timeout`, `too_large`,
  `blocked_url`, `parse_error`, `internal`.
- `message` names the node by its label, or its id if there is no label. Example:
  "Source 'Tech News' returned 404 Not Found".
- `hint` is a recovery suggestion. Example: "Check that the URL opens in your browser".

### Node state transitions (within one run)

```
pending ──(not reachable from output)──────────▶ skipped
pending ──(inputs settled)──▶ running ──▶ success
                                     └──▶ error   (exception / timeout / run deadline)
```
A node's inputs are *settled* when every input has a status of success or error.
An input with an error contributes `[]`. A node's `upstreamErrors` is the union of:
- its inputs that have status error, and
- the `upstreamErrors` of every input.

## Validation Issue (pre-run)

`{ code, message, nodeId?, edge?, path? }`. All issues are collected and returned
together, not just the first one. The codes are:

| Code | Trigger |
|------|---------|
| `schema` | JSON Schema violation (`path` is a JSON Pointer) |
| `duplicate_node` | Two nodes share an `id` |
| `unknown_node` | Edge refers to a missing node |
| `duplicate_edge` | Same `from`→`to` twice |
| `self_loop` | `from` = `to` |
| `cycle` | Cycle detected; message lists the node ids in the cycle |
| `arity` | Wrong number of inputs for the node type |
| `output_count` | Not exactly one `output` node |
| `too_many_sources` | More than 10 source nodes (every source is fetched at once) |
| `invalid_regex` | RE2 fails to compile, or pattern > 500 chars |
| `invalid_date` | `from`/`to` neither ISO datetime nor ISO duration; or `from` > `to` |

## Correctness Properties

These invariants are the property-based test targets (Constitution III). In the list
below, `x` is any list of Items and `c` is any valid config.

| Operator | Property |
|----------|----------|
| filter | `filter(x) ⊆ x`, keeping relative order; `len(filter(x)) ≤ len(x)`; items are unchanged; `filter(filter(x)) = filter(x)`; `filter(x) + filter_negated(x)` equals, as a multiset, the items of `x` where the field is not missing |
| sort | output is a permutation of `x`; `sort(sort(x)) = sort(x)`; stable (equal keys keep their input order); items missing the field form a suffix; asc and desc agree on the items whose keys are distinct and not missing |
| dedupe | `dedupe(x) ⊆ x`, keeping order; `dedupe(dedupe(x)) = dedupe(x)`; there are no two items with an equal non-missing key; every distinct key in `x` appears once; items missing the key are all kept |
| limit | `len(limit_n(x)) = min(n, len(x))`; `limit_n(x)` is a prefix of `x`; `limit_n(limit_m(x)) = limit_min(n,m)(x)` |
| map | `len(map(x)) = len(x)`; order kept; `rename a→b` then `rename b→a` restores the item when `b` was absent beforehand; `map` with no-op ops is the identity |
| merge | `len(merge(a,b)) = len(a)+len(b)`; `merge(a,[]) = a`; concatenation in input order |
| all | deterministic: same input and config give equal output; input list and items are never mutated |
| normalize | every Item has the 4 standard fields with the correct types; `published` is UTC or null; normalizing never raises on arbitrary record dicts |
| runner | a source that raises never causes the run to raise; every node in the pipe has exactly one report; `count ≥ len(preview)`; `len(preview) ≤ 5` |
