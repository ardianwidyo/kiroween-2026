# Data Model: Haunted Canvas Pipe Editor

Phase 1 output for [plan.md](plan.md). All of these are client-side shapes. The
**Pipe document** and the **RunResult** are owned by feature `001-pipe-engine`
(`packages/pipe-schema/pipe.schema.json` and
[../001-pipe-engine/data-model.md](../001-pipe-engine/data-model.md)). This feature
uses them as they are and does not redefine them.

All objects are treated as immutable. Updates return new objects (research R4).

## Pipe (shared, unchanged)

The generated type `Pipe` from `src/pipe/pipe.generated.ts`. The editor relies on
these rules from the schema:
- `id`: a slug (`^[a-z0-9][a-z0-9-]{0,63}$`);
- `name`: 1–80 characters;
- nodes: 1–50, each `id` matching `^[A-Za-z][A-Za-z0-9_-]{0,39}$`;
- edges: up to 100;
- `additionalProperties: false` everywhere, which is why the layout lives outside
  the pipe.

A pipe is **empty** when it has no source node. Run is disabled for an empty pipe
(FR-014). A **new empty pipe** is `{ schemaVersion: 1, id: "untitled-pipe", name: "Untitled
Pipe", description: "", nodes: [<output>], edges: [] }`. It always starts with
one output node. A document needs at least one node, and every pipe needs exactly one
output.

## Layout

```ts
type Layout = Readonly<Record<NodeId, { x: number; y: number }>>;
```
- Keys MUST be a subset of the pipe's node ids. Restore and import drop unknown keys.
- A node without an entry gets an automatic position (dagre, research R3).
- Changing the layout does not change what runs. A layout change does **not** bump
  `previewRevision` (see Editor State), so dragging a node never triggers a run.

## Editor State (`editorStore`)

| Field | Type | Notes |
|---|---|---|
| `pipe` | `Pipe` | The source of truth for what runs |
| `layout` | `Layout` | |
| `selection` | `{ kind: "node", id } \| { kind: "edge", from, to } \| null` | Not part of undo history |
| `revision` | integer | +1 on every committed change to `pipe` or `layout`; used by the draft autosave |
| `previewRevision` | integer | +1 only when `pipe` changes; run results are keyed to it |
| `livePreview` | boolean | Default `true`. Kept in the draft envelope settings |
| `dirtySinceLoad` | boolean | `true` after any change since the last open/new/import. Used for the replace confirmation (FR-027) |

**Undo history** (zundo): only `{pipe, layout}`, limit 50. Undo and redo bump
`revision`, and bump `previewRevision` when `pipe` changed.

### Editor operations (pure, in `src/editor/ops.ts`)

Each operation is `(EditorDoc, args) → Result<EditorDoc, OpRefusal>`, where
`EditorDoc = {pipe, layout}`.

| Op | Effect | Refused when |
|---|---|---|
| `addNode(type, position?)` | Appends a node with the catalog defaults and `uniqueId(type)` (for example `filter`, `filter-2`) | 50 nodes already; a second `output` |
| `removeNode(id)` | Removes the node, every edge touching it, and its layout entry | It is the only `output` (the user is told to add another output first) |
| `duplicateNode(id)` | Copies the node with a new id and an offset position, without edges | Same as `addNode` |
| `updateConfig(id, config)` | Replaces `config`. Validity is reported by checks, not enforced | Never (invalid values are allowed and shown as problems) |
| `relabel(id, label)` | Sets or clears `label` (≤ 60 characters) | Too long |
| `renameNode(id, newId)` | Changes the id and updates edges and layout | Id pattern not matched; id already used |
| `addEdge(from, to)` | Adds an edge. For merge, it is added after the existing inputs | `canConnect` is false (below) |
| `removeEdge(from, to)` | Removes the edge | Not found |
| `reorderMergeInputs(mergeId, orderedFromIds)` | Reorders the edges into the merge so that they follow the given order | Not a permutation of the current inputs |
| `moveNode(id, position)` | Updates the layout only | Not found |
| `tidyLayout()` | Replaces the layout with dagre's | Never |

**`canConnect(doc, from, to)`** → `{ ok: true } | { ok: false, reason }`. Reasons,
each with a user-facing message:
- `self` ("A node can't feed itself");
- `from_output` ("The output is the end of the pipe");
- `to_source` ("Sources don't take inputs");
- `input_full` ("{label} takes only one input — remove its current connection
  first");
- `duplicate`;
- `cycle` ("That would make the spirits loop forever").

The arity rules come from the catalog: `source.*` takes 0 inputs, `merge` takes 2 or
more, and every other type takes exactly 1.

**Invariants (property tests)**:
- Ops never mutate their input.
- After any sequence of successful ops: no edge points to a missing node, there are
  no cycles, no node is over its maximum input count, exactly one output exists, and
  the node ids are unique.
- The layout keys are always ⊆ the node ids.

## Node Type Catalog entry (`src/pipe/catalog.ts`)

| Field | Type | Notes |
|---|---|---|
| `type` | `Pipe["nodes"][number]["type"]` | The discriminator |
| `kind` | `"source" \| "operator" \| "output"` | Palette group |
| `inputs` | `{ min: number; max: number \| null }` | `source` {0,0}, `merge` {2,null}, the rest {1,1} |
| `title` | string | Palette name, for example "RSS / Atom feed" |
| `blurb` | string | One spooky but clear sentence |
| `defaultConfig` | the type's config | Must be a valid config, except that the url is empty for sources, which the checks flag as missing |
| `fields` | `FieldSpec[]` | Order shown in the side panel |

**FieldSpec**: `{ key, widget, schemaPointer, showWhen? }`
- `widget` is one of `url | text | select | number | toggle | keyValue | opsList |
  fieldMap`.
- `label`, `help`, `enum`, `min`, and `max` are read from the schema at
  `schemaPointer`.
- `showWhen` is a predicate on the config, for example: `value` only for
  `contains`/`regex`, and `from`/`to` only for `dateBetween`.

**Defaults**:

| Type | Default config |
|---|---|
| `source.feed`, `source.csv`, `source.json` | `{url:""}` |
| `filter` | `{field:"title", op:"contains", value:""}` |
| `sort` | `{field:"published", direction:"desc"}` |
| `dedupe` | `{field:"link"}` |
| `limit` | `{count:10}` |
| `map` | `{ops:[{rename:{from:"summary",to:"description"}}]}` |
| `merge`, `output` | `{}` |

## Editor Problem

```ts
type ProblemSource = "local" | "service";
interface EditorProblem {
  source: ProblemSource;
  code: string;          // service ValidationIssue codes (001 data-model) + local "missing_url"-style schema codes
  message: string;       // plain language, shown as-is
  nodeId?: string;
  edge?: { from: string; to: string };
  path?: string;         // JSON Pointer into the pipe document
  field?: string;        // resolved by fixTarget (research R13)
}
```
- The **local** problems are recalculated on every `previewRevision`.
- The **service** problems come from a `422 invalid_pipe` response. They are kept
  until the next run for a newer `previewRevision`.
- When local problems exist, live preview does not run (US3-3).

## Run View State (`runStore`)

| Field | Type | Notes |
|---|---|---|
| `phase` | `"idle" \| "waiting" \| "running" \| "done" \| "rejected" \| "failed" \| "cooldown"` | See the transitions below |
| `result` | `RunResult \| null` | The last accepted result |
| `resultRevision` | integer \| null | The `previewRevision` that `result` belongs to |
| `serviceError` | `{ kind: "network" \| "rate_limited" \| "too_large" \| "not_found" \| "server" \| "bad_response", message, retryAt? }` \| null | |
| `inFlightRevision` | integer \| null | |

The result is **stale** when `resultRevision !== editorStore.previewRevision`
(FR-020). The UI dims the previews and lights the candle.

### Node display status (derived)

| Engine report | Display status | Badge | Effect |
|---|---|---|---|
| `success` with `upstreamErrors=[]` | `alive` | "✓ {count}" | ectoplasm glow |
| `success` with `upstreamErrors≠[]` and `count=0` | `starved` | "No input — {upstream label} is cursed" | none |
| `success` with `upstreamErrors≠[]` and `count>0` | `partial` | "✓ {count} · {n} cursed upstream" | glow |
| `error` | `cursed` | "Cursed" | tombstone card |
| `skipped` | `adrift` | "Not part of the run" | dimmed |
| no report (new node, stale) | `unknown` | "Not run yet" | none |
| local problem on the node | `invalid` | "Needs attention" | blood border |

An edge is drawn as **flowing** when the report for its `from` node is `alive` or
`partial` with `count > 0`, and the result is not stale.

### Run phase transitions

```
idle ──edit & checks pass & live──▶ waiting ──debounce/spacing elapsed──▶ running
running ──200──▶ done          running ──422 invalid_pipe──▶ rejected
running ──429──▶ cooldown ──retryAt reached──▶ idle (re-schedules if stale)
running ──network/5xx/413/bad body──▶ failed (backoff; manual Run always allowed)
running ──newer revision committed──▶ (abort) waiting
any ──response for older revision──▶ ignored (no state change)
```

## Local Draft / Editor File

See [contracts/editor-file.md](contracts/editor-file.md). The envelope is
`{ format, savedAt, pipe, layout, settings }`. The draft in `localStorage` and an
exported file use the same envelope.
