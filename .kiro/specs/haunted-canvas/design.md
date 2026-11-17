# Design: Haunted Canvas

Mirrors `specs/002-haunted-canvas/{plan,research,data-model}.md` and `contracts/`.
Those files hold the full detail. This is the summary Kiro works from.

## Architecture

A Vite 6 + React 18 + strict TypeScript single-page app in `apps/web/`. It calls the
existing API on the same origin (`/api`, proxied to `:8000` in development). No backend
changes.

- `src/theme/`: `tokens.ts` (the only source of colors, glow, fog and motion durations),
  `effects.css` (ectoplasm, fog, tombstone, candle, materialize, plus reduced-motion
  variants), `useReducedMotion.ts`.
- `src/pipe/`: `pipe.generated.ts` (generated from `packages/pipe-schema/pipe.schema.json`,
  never edited), `schema.ts` (compiled Ajv 2020-12 validator and field metadata),
  `catalog.ts` (node types), `checks.ts` (local checks).
- `src/editor/`: `ops.ts` (pure edit operations + `canConnect`), `layout.ts` (dagre,
  left to right), `store.ts` (Zustand + zundo), `draft.ts` (Editor File envelope),
  `keyboard.ts`.
- `src/run/`: `client.ts` and `guards.ts` (typed fetch and response guards), `runner.ts`
  (abort plus revision gate), `scheduler.ts` (debounce, spacing, backoff), `store.ts`
  (runStore), `display.ts` (report to display status), `fixTarget.ts` (error to field).
- `src/components/`: top bar, palette, canvas (React Flow `@xyflow/react` 12 with custom
  node and edge), side panel and fields, tombstone card, output, problems, dialogs,
  announcer.
- `src/lib/`: `text.ts` (strip tags, truncate) and `safeUrl.ts` (http/https only).

## Key decisions

- **Envelope, not schema change.** The pipe schema forbids extra properties, so the layout
  and settings live beside the pipe in `{format:"phantom-pipes.editor/v1", savedAt, pipe,
  layout, settings}`. Drafts go to `localStorage` key `phantom-pipes:draft:v1`, written
  500 ms after the last change. Exports use the same envelope.
- **Immutable state.** Every edit is a pure `(EditorDoc, args) → Result<EditorDoc,
  OpRefusal>`. zundo keeps the history of `{pipe, layout}`, limit 50.
- **Two revisions.** `revision` goes up on any change to the pipe or layout and drives the
  autosave. `previewRevision` goes up only when the pipe changes, and run results are
  keyed to it, so dragging a node never triggers a run.
- **Local checks.** Ajv on the shared schema plus a TS port of the engine's graph rules
  (cycles, arity, a single output, dangling edges, the `invalid_date` rule). The regex
  itself is left to the service (RE2).
- **Schema-driven forms.** Field labels, help text, enums and ranges are read from the
  schema through each catalog field's `schemaPointer`.
- **Scheduler.** 800 ms trailing debounce. Runs at least 3 s apart (the API allows
  20/min). At most one request in flight: a newer revision aborts it, and a response is
  applied only if it matches the current `previewRevision`.
- **Fonts.** Cinzel and Inter, self-hosted with @fontsource (OFL). No third-party
  runtime requests.

## Data model (summary)

- **Editor state**: `pipe`, `layout` (keys ⊆ node ids), `selection`, `revision`,
  `previewRevision`, `livePreview` (default on), `dirtySinceLoad`.
- **Empty pipe**: one with no source node. A new pipe holds only its output node, with id
  `untitled-pipe`.
- **Catalog entry**: `type`, `kind`, `inputs {min,max}` (sources 0/0, merge 2/∞, the rest
  1/1), `title`, `blurb`, `defaultConfig`, `fields[]`.
- **EditorProblem**: `{source: "local"|"service", code, message, nodeId?, edge?, path?,
  field?}`.
- **runStore**: `phase` (idle, waiting, running, done, rejected, failed, cooldown),
  `result`, `resultRevision`, `serviceError`, `inFlightRevision`. The result is stale
  when `resultRevision !== previewRevision`.
- **Display status**: alive, starved, partial, cursed, adrift, unknown, invalid (see
  `data-model.md` for badge and effect per status).

## Interfaces

- **API client** (`contracts/api-client.md`): `GET /api/pipes`, `GET /api/pipes/{id}`,
  `POST /api/pipes/run`. Every response is checked by a guard before use.
- **Editor File** (`contracts/editor-file.md`): the envelope above. Import and restore
  check the pipe with Ajv, drop layout keys that aren't node ids, and accept graph-rule
  problems (a half-built pipe is a valid draft).
- **UI contract** (`contracts/ui-contract.md`): regions, accessible names, the
  effect→meaning table, and the keyboard map.
- **Extension point for `seance-medium`**: `replaceDocument(doc, {origin:"seance"})`.

## Error handling

| Response | Phase | What the user sees |
|---|---|---|
| 200 with node errors | done | Tombstone on each failed node with message, hint and Exorcise; starved nodes name the cursed upstream |
| 422 `invalid_pipe` | rejected | Problems list; nodes marked; clicking a problem selects its node |
| 429 | cooldown | "Too many summonings" with a 60 s countdown (the API sends no Retry-After) |
| 413 | failed (`too_large`) | "This pipe is too big to summon" |
| 404 | failed (`not_found`) | The example is missing; offer the list again |
| network / 5xx | failed (`network` / `server`) | Friendly message; backoff 2, 4, 8 s, at most 30 s; manual Run always allowed |
| body fails its guard | failed (`bad_response`) | Generic message; details only in the console |

The canvas never changes because of a service error. Storage failures show a one-time
notice, and the editor keeps working.

## Correctness Properties (property-based tests, fast-check)

| Area | Property |
|---|---|
| ops | never mutate their input (deep-frozen inputs) |
| ops | after any sequence of successful ops: no edge points to a missing node, no cycles, no node over its input maximum, exactly one output, node ids unique |
| ops | layout keys ⊆ node ids after every op |
| ops | `addEdge` succeeds iff `canConnect` is ok, and then never creates a cycle or breaks arity |
| ops | `removeNode` leaves no dangling edges and no layout entry for the removed id |
| ops | `uniqueId` never returns an id already in the pipe and always matches the id pattern |
| history | undo after any op restores the previous `{pipe, layout}` exactly |
| draft | `parse(serialize(doc)) = doc` for every editor-made document (SC-006) |
| draft | parse never throws: any input gives either a document or a rejection with a reason |
| checks | every editor-made document with no local problems passes Ajv on the shared schema (SC-007) |
| scheduler | for any interleaving of edits and responses, the applied result always belongs to the latest `previewRevision` (SC-005) |
| scheduler | a burst of edits inside the debounce window makes exactly one run; runs are ≥ 3 s apart |
| display | stale results never show a flowing edge |
| text | sanitized output never contains markup; `safeUrl` accepts only http/https |

## Testing

Vitest + Testing Library for units and components, fast-check for the properties above,
Playwright with `/api` mocked for US1–US6 (plus one `@live` smoke test), and
`@axe-core/playwright` for zero violations in idle, running and error states. Coverage
gate: 80% lines on `src/`.
