---

description: "Task list for the Haunted Canvas pipe editor"
---

# Tasks: Haunted Canvas Pipe Editor

**Input**: Design documents from `/specs/002-haunted-canvas/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED.
- Constitution III requires property-based tests (fast-check for TypeScript).
- The project rules require TDD (write the test, watch it fail, then implement), E2E
  tests for the critical flows, and ≥ 80% coverage.
- In each story, the test tasks come first and MUST fail before implementation
  starts.

**Organization**: Tasks are grouped by user story so each story can be implemented and
tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US6)
- All paths are relative to the repository root

## Path Conventions

- Web app: `apps/web/` (`src/`, `tests/`, config at the package root)
- Unit tests sit next to the code as `*.test.ts(x)`. Property, contract, and E2E suites
  live in `apps/web/tests/{property,contract,e2e}/`. Fixtures live in
  `apps/web/tests/fixtures/`
- Shared schema (read-only for this feature): `packages/pipe-schema/pipe.schema.json`
- The engine API (unchanged): `apps/api/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Kiro mirror, the Vite app, tooling, and the test harnesses.

- [x] T000 Mirror this feature to `.kiro/specs/haunted-canvas/` **before any implementation** (Constitution II; `.kiro/steering/spec-workflow.md`):
  - `requirements.md` in EARS format, derived from spec.md (FR-001–FR-035, SC-001–SC-009)
  - `design.md`, derived from plan.md, research.md, data-model.md, and contracts/. It includes the editor-op invariants as Correctness Properties
  - `tasks.md`, listing these tasks with requirement IDs
- [X] T001 Scaffold `apps/web/` with Vite 6 + React 18 + TypeScript 5 (remove `apps/web/.gitkeep`):
  - `package.json`, name `phantom-pipes-web`, `"type": "module"`, `"engines": { "node": ">=22" }`
  - `index.html` with `<html lang="en">` and the title "Phantom Pipes"
  - `src/main.tsx`
  - `tsconfig.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `resolveJsonModule`
- [X] T002 Install the runtime dependencies in `apps/web/package.json`: `@xyflow/react@^12`, `@dagrejs/dagre`, `zustand@^5`, `zundo`, `@tanstack/react-query@^5`, `ajv@^8`, `ajv-formats`, `@fontsource/cinzel`, `@fontsource/inter`. Install the dev dependencies: `tailwindcss@^3`, `postcss`, `autoprefixer`, `json-schema-to-typescript`, `vitest`, `@vitest/coverage-v8`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `fast-check`, `@playwright/test`, `@axe-core/playwright`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `prettier`. Commit `package-lock.json`
- [X] T003 Configure `apps/web/vite.config.ts`:
  - `server.proxy['/api'] = 'http://localhost:8000'`
  - `server.fs.allow` includes `../../packages/pipe-schema`
  - a Vitest block with `environment: 'jsdom'`, `setupFiles: ['src/test/setup.ts']`, and coverage provider `v8` with `thresholds.lines = 80`. Exclude `src/pipe/pipe.generated.ts`, `src/main.tsx`, and `tests/e2e/**`
- [X] T004 [P] Configure `apps/web/eslint.config.js` (typescript-eslint strict, react-hooks, jsx-a11y recommended, and a `no-restricted-syntax` rule that bans `dangerouslySetInnerHTML`). Also configure `apps/web/.prettierrc` and the npm scripts `lint`, `typecheck` (`tsc --noEmit`), `test`, `test:contract`, `e2e`, `gen:types`
- [X] T005 [P] Create `apps/web/playwright.config.ts`:
  - `webServer` runs `npm run dev`; `baseURL` is `http://localhost:5173`
  - one project, chromium
  - `grepInvert: /@live/` unless `PHANTOM_API_URL` is set
  - traces kept on failure
- [X] T006 [P] Create `apps/web/src/test/setup.ts` (jest-dom matchers, a `matchMedia` stub that can switch `prefers-reduced-motion`, a `ResizeObserver` stub for React Flow, and a `localStorage` reset after each test) and `apps/web/tests/property/fc.config.ts` (`fc.configureGlobal({ numRuns: 500 })`)
- [X] T007 [P] Add the `apps/web` lint, typecheck, test, and e2e commands to the merge-gate section of the root `README.md`

**Checkpoint**: `npm run lint`, `npm run typecheck`, and `npm test` pass on an empty app, and `npm run dev` serves a blank page.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Generated types, schema access, the catalog, local checks, theme tokens, the API client, and the stores. Every story needs these.

### Tests (write first, must fail)

- [X] T008 [P] Write the tests for `apps/web/src/theme/tokens.test.ts`:
  - every declared text/background pair has a WCAG contrast ratio ≥ 4.5:1. The pairs are bone/mist/ectoplasm/pumpkin on crypt/surface/raised, `bloodText` on `raised`, and `blood` on `surface`
  - the pair `blood` on `raised` is **not** declared as a text pair (measured 4.18:1)
  - every motion duration is ≤ 600 ms
- [X] T009 [P] Write the tests for `apps/web/src/pipe/schema.test.ts`:
  - the compiled Ajv validator accepts all 3 files in `packages/pipe-schema/examples/`
  - it rejects a node with `type: "scrape"`, and rejects `limit.count = -1` with an error whose `instancePath` is `/nodes/<i>/config/count`
  - `fieldMeta('#/$defs/LimitConfig/properties/count')` returns the schema `description`, `minimum: 0`, and `maximum: 500`
- [X] T010 [P] Write the tests for `apps/web/src/pipe/catalog.test.ts`:
  - the catalog has exactly the 10 schema node types
  - arity: `source.*` `{min:0,max:0}`, `merge` `{min:2,max:null}`, all others `{min:1,max:1}`
  - every `defaultConfig` passes Ajv for its type, **except** sources, whose only error is the empty `url`
  - every `FieldSpec.schemaPointer` resolves in the schema
  - the defaults match data-model.md exactly (`filter` `{field:"title", op:"contains", value:""}`, `sort` `{field:"published", direction:"desc"}`, `dedupe` `{field:"link"}`, `limit` `{count:10}`, `map` `{ops:[{rename:{from:"summary",to:"description"}}]}`)
- [X] T011 [P] Write the tests for `apps/web/src/pipe/checks.test.ts`. Use the fixture files in `apps/web/tests/fixtures/pipes/`: `cycle.json`, `self-loop.json`, `duplicate-node.json`, `unknown-node.json`, `duplicate-edge.json`, `merge-one-input.json`, `two-outputs.json`, `no-output.json`, `eleven-sources.json`, `date-from-after-to.json`, `date-malformed.json` (`from: "last tuesday"`), `bad-schema-limit.json`, `regex-lookaround.json`. Create the fixtures in this task. Each fixture yields exactly the expected `{code,nodeId}` set from the 001 code table (`schema`, `duplicate_node`, `unknown_node`, `duplicate_edge`, `self_loop`, `cycle`, `arity`, `output_count`, `too_many_sources`, `invalid_date`). `regex-lookaround.json` yields **no** local issue (research R5). The 3 examples yield none
- [X] T012 [P] Write the tests for `apps/web/src/run/guards.test.ts`:
  - `isRunResult` accepts a recorded real response (save it as `apps/web/tests/fixtures/run/graveyard-ok.json`), and also `graveyard-hn-404.json`
  - it rejects: `status:"weird"`, a negative `count`, `preview.length > 5`, `upstreamErrors` that is not an array, and an `error` with no `message`
  - `isErrorBody` and `isPipeSummaryList` are covered the same way
- [X] T013 [P] Write the tests for `apps/web/src/run/client.test.ts`, with mocked `fetch`. Map every row of [contracts/api-client.md](contracts/api-client.md) "Response handling" to its typed outcome:
  - `200` → `ok`
  - `422 invalid_pipe` → `rejected` with issues; `422` with another code → `server`
  - `404` → `not_found`; `413` → `too_large`; `429` → `rate_limited` with `retryAt = now + 60 s`; `5xx` → `server`
  - a network error → `network`; a bad body → `bad_response`
  - the request is aborted after 35 s
  - the run body is always `{pipe}`, never `{pipeId}`
- [X] T014 [P] Write the tests for `apps/web/src/run/display.test.ts`. Cover every row of the data-model "Node display status" table: `alive`, `starved`, `partial`, `cursed`, `adrift`, `unknown`, `invalid`. Also cover `isEdgeFlowing`, which is true only when the `from` node is `alive` or `partial` with `count > 0` **and** the result is not stale
- [X] T015 [P] Write the tests for `apps/web/src/lib/text.test.ts` and `apps/web/src/lib/safeUrl.test.ts`:
  - `stripTags('<b>x</b><script>alert(1)</script>')` returns `'x'` and runs no script
  - `truncate` stops at 200 characters and adds `…`
  - `safeUrl` accepts only `http:` and `https:`, and rejects `javascript:`, `data:`, `file:`, and relative URLs

### Implementation

- [X] T016 Create `apps/web/scripts/gen-types.mjs`. It runs `json-schema-to-typescript` on `../../packages/pipe-schema/pipe.schema.json` and writes `apps/web/src/pipe/pipe.generated.ts` with a "GENERATED, do not edit" banner. With `--check`, it exits 1 if the output differs from the file. Run it and commit the output
- [X] T017 Create `apps/web/src/pipe/schema.ts`:
  - import the schema JSON directly, never copy it
  - export `validatePipe(doc) → AjvError[]`, compiled once with `ajv/dist/2020` + `ajv-formats`, `allErrors: true`
  - export `fieldMeta(pointer) → {label, description, enum?, minimum?, maximum?, maxLength?, default?}`
  - export the types `Pipe`, `PipeNode`, `NodeType`, re-exported from the generated file

  (makes T009 pass)
- [X] T018 Create `apps/web/src/pipe/catalog.ts`, following data-model.md "Node Type Catalog entry":
  - each entry has `type`, `kind`, `inputs`, `title`, `blurb`, `defaultConfig`, and `fields: FieldSpec[]`
  - `FieldSpec` is `{key, widget, schemaPointer, showWhen?}`, where `widget` is one of `url | text | select | number | toggle | keyValue | opsList | fieldMap`
  - `showWhen`: `value` only for `contains`/`regex`, and `from`/`to` only for `dateBetween`

  (makes T010 pass)
- [X] T019 Create `apps/web/src/pipe/checks.ts`. `runLocalChecks(pipe) → EditorProblem[]` with `source:"local"`:
  - first, Ajv errors become `schema` issues, each with a JSON Pointer `path`
  - then the graph rules: `duplicate_node`, `unknown_node`, `duplicate_edge`, `self_loop`, `cycle` (the message lists the node ids), `arity` (from the catalog), `output_count`, `too_many_sources` (> 10), and `invalid_date` (the service's rule: each of `from`/`to` must be an ISO 8601 date-time or an ISO 8601 duration such as `-P3D`, and `from` ≤ `to` when both are date-times)
  - a size check: serialized size > 256 KB becomes `too_large`
  - no regex compilation (research R5)

  (makes T011 pass)
- [X] T020 [P] Create `apps/web/src/theme/tokens.ts` with these values: crypt `#0B0A10`, surface `#16131F`, raised `#221D2E`, bone `#EDE6D6`, mist `#A9A1B8`, ectoplasm `#7CFFB2`, pumpkin `#FF8A3D`, blood `#E5484D`, bloodText `#FF6B6F`. Also define the glow, fog, and motion durations (materialize 400 ms, glow pulse 600 ms, candle 600 ms, fog drift 600 ms per step) and an exported `TEXT_PAIRS` list. Create `apps/web/tailwind.config.ts`, which builds the theme from `tokens.ts`, and `apps/web/postcss.config.js`. Components must not hard-code colors (makes T008 pass)
- [X] T021 [P] Create `apps/web/src/theme/effects.css` with the classes `.ectoplasm`, `.ectoplasm-edge`, `.fog`, `.tombstone`, `.candle`, and `.materialize`. Every animation is ≤ 600 ms per cycle, and a single `@media (prefers-reduced-motion: reduce)` block replaces each one with a static equivalent. Also create `apps/web/src/theme/useReducedMotion.ts`, and `apps/web/src/theme/fonts.ts`, which imports `@fontsource/cinzel/700.css` and `@fontsource/inter/{400,600}.css`
- [X] T022 [P] Create `apps/web/src/lib/text.ts` (`stripTags` through `DOMParser(...,'text/html').body.textContent`, and `truncate`) and `apps/web/src/lib/safeUrl.ts` (makes T015 pass)
- [X] T023 [P] Create `apps/web/src/run/guards.ts`, with hand-written type guards for `RunResult`, `NodeReport`, `NodeError`, `ErrorBody`, `ValidationIssue`, and `PipeSummaryList` (makes T012 pass)
- [X] T024 Create `apps/web/src/run/client.ts`, with `listPipes()`, `getPipe(id)`, and `runPipe(pipe, signal)`. Each returns `Result<T, ServiceError>`, where `ServiceError.kind` is one of `"network" | "rate_limited" | "too_large" | "not_found" | "server" | "bad_response"`. The friendly messages are taken word for word from contracts/api-client.md. The client times out after 35 s and never retries (makes T013 pass)
- [X] T025 Create `apps/web/src/run/display.ts`, with `nodeDisplayStatus(report, {stale, hasLocalProblem})` and `isEdgeFlowing(fromReport, stale)` (makes T014 pass)
- [X] T026 Create `apps/web/src/editor/layout.ts`. `autoLayout(pipe, existing?) → Layout` uses dagre with `rankdir: 'LR'`, and places only the nodes that are missing from `existing`. `Layout` is `Readonly<Record<NodeId,{x,y}>>`, and its keys MUST be ⊆ the node ids. Add `layout.test.ts`: there are no overlapping 220×96 boxes for the 3 examples, and the output is deterministic
- [X] T027 Create `apps/web/src/editor/store.ts` (`editorStore`, Zustand + `zundo` temporal, limit 50, which tracks only `{pipe, layout}`). The fields `pipe`, `layout`, `selection`, `revision`, `previewRevision`, `livePreview` (default `true`), and `dirtySinceLoad` follow data-model.md. Implement `replaceDocument(doc, {origin})`, which resets history, sets `dirtySinceLoad=false`, and bumps both revisions. Also implement `commit(nextDoc, {pipeChanged})`, which bumps `revision`, and bumps `previewRevision` only when `pipeChanged`. The store never mutates state in place. Add `store.test.ts`
- [X] T028 Create `apps/web/src/run/store.ts` (`runStore`), with `phase` ∈ `idle|waiting|running|done|rejected|failed|cooldown`, `result`, `resultRevision`, `serviceError`, and `inFlightRevision`. Also add a selector `isStale = resultRevision !== editorStore.previewRevision`
- [X] T029 Create the app shell in `apps/web/src/App.tsx` and `apps/web/src/main.tsx`:
  - a `QueryClientProvider`, plus global CSS that imports the Tailwind layers, `effects.css`, and the fonts
  - the region layout from [contracts/ui-contract.md](contracts/ui-contract.md): banner, palette slot, canvas, side panel slot, Output region, Problems region, and a visually hidden `status` announcer
  - background `crypt`, with the Cinzel display font for headings only

**Checkpoint**: All foundational unit tests pass, and `npm run gen:types -- --check` exits 0.

---

## Phase 3: User Story 1 - Open an example pipe and see it work (Priority: P1) 🎯 MVP

**Goal**: The first visit shows an example pipe on the canvas. Pressing Run shows per-node status, counts, and previews, glowing edges, and the output list.

**Independent Test**: In a fresh browser, open the app, press Run on the preloaded example, and within 3 clicks see a badge and count on every node and the output list (quickstart Q1–Q2).

### Tests for User Story 1 (write first, must fail)

- [X] T030 [P] [US1] Write the tests for `apps/web/src/run/runner.test.ts`:
  - `runOnce()` reads `editorStore.pipe` and `previewRevision`, aborts any request already in flight, and calls `runPipe`
  - on `ok`, it sets `phase=done`, `result`, and `resultRevision`
  - **a response whose revision ≠ the current `previewRevision` causes no state change**
  - each outcome maps to the matching phase: `rejected`, `failed`, or `cooldown`
- [X] T031 [P] [US1] Write the property test `apps/web/tests/property/runner.latest-wins.prop.test.ts` (fast-check, SC-005). For any interleaving of commits and out-of-order response arrivals (scheduled with fake timers), the result stored at the end always has `resultRevision === previewRevision` of the last request that completed, or none at all
- [X] T032 [P] [US1] Write the component tests:
  - `apps/web/src/components/canvas/PipeNode.test.tsx`: the accessible name is `"{label or id} — {type title}, {display status}, {count} items"`; the text badge exists for every display status; there is no input handle on sources and no output handle on the output node; a 2,000-character label or title does not change the card's rendered size (fixed width and height, text clipped with `…`)
  - `apps/web/src/components/OutputRegion.test.tsx`: it shows the total count; it shows title, link, date, and summary as text; a `javascript:` link renders as plain text; a summary containing `<img onerror>` renders as plain text
- [X] T033 [P] [US1] Write `apps/web/tests/e2e/us1-open-and-run.spec.ts`. It mocks `/api/pipes`, `/api/pipes/graveyard-shift-ai-news`, and `/api/pipes/run` with the T012 fixtures, and checks:
  - the picker lists 3 examples, and the canvas shows 8 nodes
  - Run → the fog is visible while the run is pending
  - then every node shows a badge and count, the edges have the `.ectoplasm-edge` class, and the Output region lists ≤ 10 items
  - the whole flow takes ≤ 3 clicks

### Implementation for User Story 1

- [X] T034 [US1] Create `apps/web/src/run/runner.ts` with `runOnce()`: an `AbortController` per request and a revision gate. It writes to `runStore` (makes T030 and T031 pass)
- [X] T035 [P] [US1] Create `apps/web/src/components/canvas/PipeNode.tsx`:
  - a custom React Flow node with an icon, the label, a text status badge, the count, and a "truncated" marker
  - the `.ectoplasm` class when the node is `alive` or `partial`; dimmed when `adrift`; previews dimmed when stale
  - the `aria-label` defined in ui-contract.md
  - one node type for all 10 types, with handles according to the catalog `inputs`
- [X] T036 [P] [US1] Create `apps/web/src/components/canvas/EctoplasmEdge.tsx`, a custom edge with `.ectoplasm-edge` when `isEdgeFlowing`, and `apps/web/src/components/canvas/FogOverlay.tsx`, an SVG `feTurbulence` overlay with `pointer-events: none` that is visible only when `phase === "running"`
- [X] T037 [US1] Create `apps/web/src/components/canvas/PipeCanvas.tsx`:
  - map `{pipe, layout}` to React Flow nodes and edges, using `autoLayout` for nodes with no position
  - pan, zoom, `<Controls/>` (with fit view), and `fitView` on load
  - `role="application"` with `aria-label="Pipe canvas"`
  - selection writes to `editorStore.selection`
  - when the pipe is empty (no source node), an empty-state message on the canvas reads "Drag a source from the Summoning circle, or open an example"
- [X] T038 [P] [US1] Create `apps/web/src/components/ExamplePicker.tsx`. It uses `useQuery(listPipes)` with `staleTime: Infinity`. On first visit, when no draft exists, it loads the first example in name order (`graveyard-shift-ai-news`) through `getPipe` → `validatePipe` → `replaceDocument`. A pipe document that fails Ajv shows "This example is cursed beyond repair" and leaves the canvas unchanged
- [X] T039 [P] [US1] Create `apps/web/src/components/RunButton.tsx`:
  - it calls `runOnce` and reads "Summoning…" while running
  - it is disabled while the pipe is empty (no source node, data-model.md), and during `cooldown`
  - the `.candle` flame shows while the result is stale or missing, with `aria-description="Changes not yet previewed"`
  - Ctrl/⌘+Enter runs the pipe

  Also create `apps/web/src/components/TopBar.tsx`, which holds the pipe name, the picker, and the Run button
- [X] T040 [P] [US1] Create `apps/web/src/components/OutputRegion.tsx` and `apps/web/src/components/ItemDialog.tsx`:
  - text-only rendering through `stripTags` and `truncate`
  - links through `safeUrl`, with `target="_blank" rel="noopener noreferrer nofollow"`
  - extra fields capped at 20 keys
  - the dialog shows every field of the item

  Also create `apps/web/src/components/panel/PreviewList.tsx`, which shows up to 5 preview items for the selected node, using the same text rules (makes T032 pass)
- [X] T041 [US1] Wire the US1 parts into `apps/web/src/App.tsx` and make T033 pass. Create a read-only first version of `apps/web/src/components/panel/SidePanel.tsx` (`role="complementary"`, `aria-label="Node settings"`) that, for the selected node, shows its label, type, status, count, and `PreviewList`. T050 adds the editing fields to it. Extend T033 to select a node and check that its preview lists ≤ 5 items. Also add `apps/web/src/components/Announcer.tsx`, which announces "Running pipe" and "Pipe finished: {n} items" (or "{k} nodes cursed")

**Checkpoint**: US1 works on its own. Run quickstart Q1–Q2 against the real API, and check that the property and E2E tests are green.

---

## Phase 4: User Story 2 - Build or change a pipe visually (Priority: P1)

**Goal**: Drag nodes from the palette, connect them, edit settings in the side panel, delete and duplicate, and undo/redo.

**Independent Test**: From **New**, build feed → filter → limit → output using only the palette, connections, and side panel, run it, and check that the output matches the settings (quickstart Q3–Q4, Q6).

### Tests for User Story 2 (write first, must fail)

- [X] T042 [P] [US2] Write the tests for `apps/web/src/editor/ops.test.ts`. Cover each op and each refusal in the data-model "Editor operations" table:
  - `addNode` refuses at 50 nodes and for a second `output`; ids are unique (`filter`, `filter-2`, …)
  - `removeNode` removes the node's edges and layout entry, and refuses for the only `output`
  - `renameNode` checks the pattern `^[A-Za-z][A-Za-z0-9_-]{0,39}$` and refuses an id already in use
  - `relabel` refuses more than 60 characters
  - `reorderMergeInputs` refuses anything that is not a permutation of the current inputs
  - `canConnect` returns each reason with its exact message: `self` "A node can't feed itself", `from_output` "The output is the end of the pipe", `to_source` "Sources don't take inputs", `input_full` "{label} takes only one input — remove its current connection first", `duplicate`, and `cycle` "That would make the spirits loop forever". It also refuses at 100 edges
- [X] T043 [P] [US2] Write the property test `apps/web/tests/property/ops.prop.test.ts` (fast-check). For random sequences of ops applied to any example or the empty pipe:
  - (a) inputs are never mutated (deep-frozen inputs)
  - (b) no edge points to a missing node, the graph has no cycle, no node is over its max inputs, there is exactly one `output`, and node ids are unique
  - (c) the layout keys are ⊆ the node ids
  - (d) the result either passes `validatePipe`, or `runLocalChecks` flags it with the matching issue (SC-007)
  - (e) for every op: do, then undo through the store, gives back the earlier `{pipe, layout}`
- [X] T044 [P] [US2] Write the component tests in `apps/web/src/components/panel/SidePanel.test.tsx`:
  - for each node type, the fields render with the label and help text taken from `fieldMeta`
  - `showWhen` hides `value` for `dateBetween`
  - entering `-1` in limit shows the Ajv message next to the field and marks the node `invalid`
  - the label edit updates the node on the canvas
  - the merge "Connections" section reorders the inputs
- [X] T045 [P] [US2] Write `apps/web/tests/e2e/us2-build.spec.ts`:
  - New → drag feed, filter, and limit from the palette with `dragTo` onto canvas positions, and check each appears where it was dropped
  - connect feed → filter → limit → output by dragging the handles
  - try limit → feed, and check the toast "Sources don't take inputs"
  - set the URL, the filter value, and the limit count; press Run; check the output request body has the typed config
  - Delete removes a node and its edges; Ctrl+Z restores it, and Ctrl+Shift+Z removes it again

### Implementation for User Story 2

- [X] T046 [US2] Create `apps/web/src/editor/ops.ts`:
  - pure, immutable functions `(EditorDoc, args) → Result<EditorDoc, OpRefusal>`: `addNode`, `removeNode`, `duplicateNode`, `updateConfig`, `relabel`, `renameNode`, `addEdge`, `removeEdge`, `reorderMergeInputs`, `moveNode`, `tidyLayout`
  - `canConnect`, following data-model.md
  - `uniqueId(type, existingIds)`

  (makes T042 and T043 pass)
- [X] T047 [US2] Add the store actions to `apps/web/src/editor/store.ts`. They wrap each op and call `commit`. `moveNode` and `tidyLayout` use `pipeChanged:false`, so moving a node never triggers a run. On refusal, they publish the message to a toast channel. Also expose `undo()` and `redo()`, which bump both revisions when the `pipe` changed
- [X] T048 [P] [US2] Create `apps/web/src/components/Palette.tsx`:
  - `role="complementary"` with `aria-label="Summoning circle"`, and the groups "Sources", "Operators", "Output"
  - each node type is a `<button draggable>` with its catalog title and blurb
  - dropping on the canvas uses `screenToFlowPosition`; clicking or pressing Enter adds the node next to the selected node, or in the middle of the view
- [X] T049 [P] [US2] Create the field widgets in `apps/web/src/components/panel/fields/`: `UrlField.tsx`, `TextField.tsx`, `SelectField.tsx`, `NumberField.tsx`, `ToggleField.tsx`, `KeyValueField.tsx`, `OpsListField.tsx` (for map ops: rename/copy/set/remove, added, removed, and reordered), and `FieldMapField.tsx`. Each field has a labelled control, help text from `fieldMeta`, and an inline error area with `aria-describedby`. Values are committed on change
- [X] T050 [US2] Extend the read-only `apps/web/src/components/panel/SidePanel.tsx` from T041 into the editing panel:
  - the label (≤ 60 characters), the id (rename through `renameNode`), the fields from the catalog filtered by `showWhen`, and the Ajv errors mapped to fields by `instancePath`
  - `ConnectionsSection.tsx`, which lists the inputs and outputs, with reorder controls for merge inputs
  - `PreviewList`, and Delete and Duplicate buttons

  (makes T044 pass)
- [X] T051 [US2] Wire connecting and editing into `apps/web/src/components/canvas/PipeCanvas.tsx`:
  - `onConnect` calls `addEdge`, and `isValidConnection` uses `canConnect`
  - `onNodesChange` and `onEdgesChange` handle position (→ `moveNode`) and removal (→ `removeNode` / `removeEdge`)
  - a toast shows refusal reasons
  - a "Tidy up" button calls `tidyLayout`
- [X] T052 [US2] Add **New** to `apps/web/src/components/TopBar.tsx`. It loads the empty pipe from data-model.md (`id: "untitled-pipe"`, `name: "Untitled Pipe"`, a single output node), and the pipe name is edited inline (1–80 characters). Make T045 pass

**Checkpoint**: US1 and US2 both pass. Quickstart Q3, Q4, and Q6 pass.

---

## Phase 5: User Story 3 - Live preview while editing (Priority: P1)

**Goal**: Previews refresh on their own after a pause, a burst of edits makes one run, nothing runs while the pipe is invalid, and live preview can be turned off.

**Independent Test**: With an example open, type a filter word quickly and pause. Exactly one run is made, and the previews update within about 3 s (quickstart Q5).

### Tests for User Story 3 (write first, must fail)

- [X] T053 [P] [US3] Write the tests for `apps/web/src/run/scheduler.test.ts`, with fake timers:
  - 800 ms trailing debounce
  - runs are spaced at least 3 s apart, with one trailing run at the end of the window and nothing queued beyond it
  - at most one request is in flight
  - nothing runs when `livePreview=false` or when local problems exist
  - `cooldown` lasts 60 s and then re-schedules if the result is stale
  - network and 5xx errors back off at 2, 4, 8 … ≤ 30 s, only while live preview is on
  - 4xx errors are never retried
  - layout-only commits never schedule a run
- [X] T054 [P] [US3] Write the property test `apps/web/tests/property/scheduler.prop.test.ts`. For any sequence of edit timestamps, the number of runs is ≤ ⌈span / 3 s⌉ + 1 (it stays under 20 per minute). A burst with gaps under 800 ms gives exactly one run
- [X] T055 [P] [US3] Write `apps/web/tests/e2e/us3-live-preview.spec.ts`:
  - type "AI" into the filter value one key at a time; check that exactly 1 `/api/pipes/run` request is made after the pause, and that the badges update
  - set the limit to `-1`; check that no request is made, the previews are dimmed, and the Problems region lists the issue
  - turn off live preview, edit, and check that no request is made until Run is pressed

### Implementation for User Story 3

- [X] T056 [US3] Create `apps/web/src/run/scheduler.ts`. It subscribes to `editorStore.previewRevision` and calls `runOnce`, using the constants `DEBOUNCE_MS = 800`, `MIN_SPACING_MS = 3000`, `COOLDOWN_MS = 60000`, and `BACKOFF_MAX_MS = 30000`. Start it in `App.tsx` and dispose of it on unmount (makes T053 and T054 pass)
- [X] T057 [US3] Add the live preview toggle to `apps/web/src/components/TopBar.tsx` (bound to `editorStore.livePreview`). Show stale previews dimmed (`opacity` token plus the text "Out of date") in `PipeNode.tsx` and `PreviewList.tsx`
- [X] T058 [US3] Create `apps/web/src/components/ProblemsRegion.tsx`, `role="region"` with `aria-label="Problems"`. It lists the local problems as plain text. Make T055 pass. (Service problems and click-to-select are added in US4.)

**Checkpoint**: US1–US3 pass. Quickstart Q5 is about 3 s after the pause, against the real API.

---

## Phase 6: User Story 4 - Understand and fix a broken node (Priority: P2)

**Goal**: A failed node becomes a cracked tombstone with the message and an **Exorcise** button. The button opens the field to fix. Rejected pipes and service errors are explained in plain language.

**Independent Test**: Change the `hn` URL to a 404 address. The tombstone shows "Source 'Hacker News' returned 404 Not Found", the merge shows "1 cursed upstream", the output still has the arXiv items, and Exorcise focuses the URL field with the hint shown (quickstart Q7–Q9, Q15).

### Tests for User Story 4 (write first, must fail)

- [X] T059 [P] [US4] Write the tests for `apps/web/src/run/fixTarget.test.ts`, covering every mapping in research R13:
  - source runtime codes (`fetch_failed`, `http_status`, `timeout`, `too_large`, `blocked_url`, `parse_error`) → `url`
  - `invalid_regex` → `value`
  - `invalid_date` → `from`, or `to` when the path ends in `/to`
  - `schema` with path `/nodes/3/config/count` → `count`
  - `arity`, `output_count`, `unknown_node` → `"connections"`
  - anything else → the first field
- [X] T060 [P] [US4] Write the component tests in `apps/web/src/components/TombstoneCard.test.tsx` and `ProblemsRegion.test.tsx`:
  - the tombstone shows the message and hint as text, with an "Exorcise" button
  - clicking it selects the node, opens the side panel, and focuses the target field
  - service problems (`source:"service"`) render, and clicking a problem selects its node
  - a `starved` node names its upstream node ("No input — Hacker News is cursed")
- [X] T061 [P] [US4] Write `apps/web/tests/e2e/us4-cursed.spec.ts`:
  - mock the run with the `graveyard-hn-404.json` fixture: the tombstone is visible on `hn`, the merge shows "1 cursed upstream", and the output is not empty
  - press Exorcise: the URL input is focused and the hint is visible
  - mock a `422 invalid_pipe` with a `cycle` issue: the named nodes are marked, and clicking the problem selects a node
  - mock a `429`: the message is "Too many summonings" with a countdown, Run is disabled, the canvas is unchanged, and no new request is made for 60 s
  - mock `413` and a network failure: each shows its message from contracts/api-client.md

### Implementation for User Story 4

- [X] T062 [US4] Create `apps/web/src/run/fixTarget.ts` (makes T059 pass)
- [X] T063 [US4] Create `apps/web/src/components/TombstoneCard.tsx`:
  - a clip-path card with a crack SVG (static under reduced motion), the "Cursed" badge, the message in `bloodText` on `raised`, the hint, and an **Exorcise** button
  - clicking Exorcise calls `editorStore.select(node)` and `focusField(fixTarget(...))`

  Render it inside `PipeNode.tsx` when the node is `cursed`, or when a service problem points at the node
- [X] T064 [US4] Extend `apps/web/src/components/panel/SidePanel.tsx` with `focusField(key)` (a ref registry per field, plus `"connections"`) and show the run `hint` under the focused field. Show the `starved` and `partial` explanations in `PipeNode.tsx` by naming the upstream node(s) by label
- [X] T065 [US4] Extend `apps/web/src/components/ProblemsRegion.tsx`:
  - merge in the service issues from a `rejected` run, which stay until a newer `previewRevision` runs
  - each problem is a `button` that selects its node, or its edge's `from` node
  - mark the nodes those problems name as `invalid` on the canvas
- [X] T066 [US4] Create `apps/web/src/components/ServiceBanner.tsx`. It shows `runStore.serviceError` with the friendly messages from contracts/api-client.md, a 60 s countdown for `rate_limited`, and a Dismiss button. It never changes the canvas. Make T060 and T061 pass

**Checkpoint**: US1–US4 pass. Quickstart Q7, Q8, Q9, and Q15 pass. The demo's "cursed source → Exorcise" scene can be recorded.

---

## Phase 7: User Story 5 - Keep working without losing changes (Priority: P2)

**Goal**: The draft survives a reload, replacing work asks for confirmation, and export/import use the Editor File envelope.

**Independent Test**: Edit, reload, and check that everything is restored. Then Export → New (confirm) → Import, and check the pipe is identical. A random file is refused with a reason (quickstart Q10–Q11).

### Tests for User Story 5 (write first, must fail)

- [X] T067 [P] [US5] Write the tests for `apps/web/src/editor/draft.test.ts`, following [contracts/editor-file.md](contracts/editor-file.md):
  - `serialize` produces `{format:"phantom-pipes.editor/v1", savedAt, pipe, layout, settings}`
  - `parse` accepts the envelope **and** a plain pipe (which gets `layout = {}` and the default settings)
  - it refuses: files > 256 KB (before parsing), JSON that does not parse, an unknown `format` ("This file is from a newer Phantom Pipes"), and a `pipe` that fails Ajv (the reason names the node and type, for example "node 'x' has an unknown type 'scrape'")
  - it drops layout keys that are not node ids and positions that are not finite numbers
  - it accepts a pipe with graph-rule problems (a valid draft)
  - storage access that throws is handled, and `isStorageAvailable` reports false
- [X] T068 [P] [US5] Write the property test `apps/web/tests/property/draft.roundtrip.prop.test.ts`. For any doc made by the editor ops, `parse(serialize(doc))` deep-equals `{pipe, layout}` (SC-006)
- [X] T069 [P] [US5] Write `apps/web/tests/e2e/us5-keep-work.spec.ts`:
  - edit (move a node, change the limit) → reload → identical, with the text "Restored draft from …"
  - Export (capture the download) → New → the confirmation dialog: Cancel keeps the work, Confirm replaces it
  - Import the downloaded file → identical
  - Import `apps/web/tests/fixtures/not-a-pipe.txt` → the reason is shown and the canvas is unchanged
  - corrupt the `localStorage` draft → reload → the first example is loaded, with a message

### Implementation for User Story 5

- [X] T070 [US5] Create `apps/web/src/editor/draft.ts`, with `serialize`, `parse`, `loadDraft`, `saveDraft`, and `isStorageAvailable`. The storage key is `phantom-pipes:draft:v1`, and every storage call is wrapped in try/catch (makes T067 and T068 pass)
- [X] T071 [US5] Add autosave to `apps/web/src/editor/store.ts`. It writes 500 ms after the last commit, and is skipped when nothing changed since load. On start it restores the draft before the ExamplePicker first-visit load. When storage is unavailable, it shows the one-time notice "Your changes won't survive a reload in this browser"
- [X] T072 [P] [US5] Create `apps/web/src/components/ConfirmDialog.tsx`, an accessible modal (`role="alertdialog"`, focus trap, Esc cancels). Use it in New, ExamplePicker, and Import whenever `dirtySinceLoad` is true (FR-027)
- [X] T073 [US5] Create `apps/web/src/components/FileMenu.tsx`:
  - Export downloads `<pipe.id>.pipe.json` with 2-space indent
  - Import is a file input that accepts `.json`; it checks the size first, then `parse`, then `replaceDocument`, and refusal reasons are shown as text

  Add it to `TopBar.tsx`. Make T069 pass

**Checkpoint**: US1–US5 pass. Quickstart Q10 and Q11 pass.

---

## Phase 8: User Story 6 - Use the canvas with a keyboard (Priority: P3)

**Goal**: Every editing action works from the keyboard, with visible focus, and screen readers hear node names, statuses, counts, and run phases.

**Independent Test**: With the keyboard only, build source → limit → output, run it, and read the output count (quickstart Q12). The axe audit reports zero violations.

### Tests for User Story 6 (write first, must fail)

- [X] T074 [P] [US6] Write the tests for `apps/web/src/editor/keyboard.test.ts`, covering the [contracts/ui-contract.md](contracts/ui-contract.md) keyboard map:
  - ←/→ move to the upstream/downstream node, and ↑/↓ move to the previous/next sibling in the same rank
  - Shift+arrows move the node by 20 px
  - Enter opens the panel; `C` opens Connect; Delete/Backspace removes; Ctrl/⌘+D duplicates
  - Ctrl/⌘+Z and Ctrl/⌘+Shift+Z do nothing while focus is in a text input
  - Esc returns focus to the node
- [X] T075 [P] [US6] Write the component test `apps/web/src/components/canvas/ConnectDialog.test.tsx`. The listbox shows only the targets that `canConnect` allows. Choosing one calls `addEdge`, and Esc closes it and restores focus
- [X] T076 [P] [US6] Write `apps/web/tests/e2e/us6-keyboard-a11y.spec.ts`:
  - keyboard only: Tab to the palette → Enter on *Limit* → `C` → choose Output → Enter → type the count → Ctrl+Enter
  - the announcer text includes "Pipe finished"
  - focus is visible at every step (the `:focus-visible` outline uses the pumpkin token)
  - `@axe-core/playwright` reports zero violations in 4 states: idle, running, cursed node, and side panel open (SC-008)
  - with `reducedMotion: 'reduce'`, the computed `animation-name` is `none` on `.ectoplasm-edge`, `.fog`, `.candle`, and `.tombstone`

### Implementation for User Story 6

- [X] T077 [US6] Create `apps/web/src/editor/keyboard.ts`, which binds keys to node focus and store actions, and attach it in `PipeCanvas.tsx`. Neighbours are found from the edges, and siblings from the layout rank (makes T074 pass)
- [X] T078 [US6] Create `apps/web/src/components/canvas/ConnectDialog.tsx`, a listbox of allowed targets that calls `addEdge` (makes T075 pass)
- [X] T079 [US6] Make palette activation focus the new node. Add a global `:focus-visible` style with the pumpkin ring to `effects.css`. Make `Announcer.tsx` announce `cooldown`, `rejected`, and `failed`. Fix any axe findings so that T076 passes

**Checkpoint**: Every story passes on its own. Quickstart Q12 and Q13 pass.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Mobile view-only, parity with the live API, the gate, docs, and the Kiro mirror.

- [X] T080 [P] Add a mobile view-only mode below 768 px (FR-035) through `apps/web/src/theme/useNarrowScreen.ts` (`matchMedia('(max-width: 767px)')`):
  - in `App.tsx`, the palette and side-panel forms are not rendered
  - in `PipeCanvas.tsx`, `nodesDraggable={false}` and `nodesConnectable={false}`
  - the Output region is a bottom sheet
  - the picker and Run still work

  Add `apps/web/tests/e2e/mobile.spec.ts` with a 390×844 viewport (quickstart Q14)
- [X] T081 [P] Write the contract test `apps/web/tests/contract/parity.contract.test.ts`, which is skipped unless `PHANTOM_API_URL` is set. For every fixture in `apps/web/tests/fixtures/pipes/` and the 3 examples, the `{code,nodeId}` set from `runLocalChecks` must equal the one from `POST /api/pipes/validate`. The exception is `regex-lookaround.json`, which must show `invalid_regex` only on the service side (research R5). The test also checks that a live `POST /api/pipes/run` response passes `isRunResult`
- [X] T082 [P] Write the live smoke test `apps/web/tests/e2e/live.spec.ts`, tagged `@live`: open an example → Run → the output count is > 0 within 15 s (SC-001)
- [X] T083 Use the `origin` option that T027 already gives `replaceDocument` in `apps/web/src/editor/store.ts`: with `origin:"seance"`, nodes get the `.materialize` class for 400 ms (static under reduced motion). Add a unit test. This is the extension point for `seance-medium` in ui-contract.md
- [X] T084 Run the gate in `apps/web`:
  - `npm run gen:types -- --check`, `lint`, `typecheck`, and `test -- --coverage` (≥ 80% lines)
  - `npm run e2e`. **US6 is part of the gate** (Constitution IV): the gate fails unless `us6-keyboard-a11y.spec.ts` passes, including zero axe violations
  - check that the gzip size of the initial JS bundle is < 350 KB (`npx vite build`, then inspect `dist/assets`)
  - performance (plan Technical Context): add `apps/web/tests/e2e/perf.spec.ts`, which loads a 50-node fixture (`apps/web/tests/fixtures/pipes/fifty-nodes.json`) and records with the Playwright trace that the first canvas paint is < 2 s and that a 2-second pan keeps frame times ≤ 16.7 ms on average (60 fps)
  - licenses (FR-032): list every font and SVG asset with its license in `apps/web/ASSETS.md`. Only OFL, MIT, or own work is allowed, and no third-party trademarks

  Record the results in `specs/002-haunted-canvas/quickstart.md` under "Last verified"
- [X] T085 Run every manual scenario Q1–Q16 in `specs/002-haunted-canvas/quickstart.md` against the real API, and time Q16 (it must be < 60 s, SC-009)
- [X] T086 [P] Update `.kiro/steering/tech.md`: add `@dagrejs/dagre`, `zundo`, Ajv 2020, `json-schema-to-typescript`, `@fontsource` Cinzel and Inter, and the Editor File envelope. Also update `.kiro/steering/structure.md`: the web tests live next to the code (`*.test.ts(x)`) or in `apps/web/tests/{property,contract,e2e}/`
- [X] T087 [P] Update `docs/DEMO_SCRIPT.md` with a "Canvas slice (feature `002-haunted-canvas`)" section for scenes 0:30–1:45: open example → edit → live preview → break the source → Exorcise
- [X] T088 [P] Add an entry to `docs/KIRO_USAGE.md` for the notable Kiro moments of this feature (spec mirror, steering `fileMatch` on `apps/web/**`, and any property test that caught a bug)
- [X] T089 Re-sync `.kiro/specs/haunted-canvas/tasks.md` with the finished checkboxes, and run `/speckit-converge`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T000 (the Kiro mirror) comes first, before any code.
- **Foundational (Phase 2)**: depends on Setup. Blocks every story. T016 (types) comes before T017–T019. T027 depends on T026.
- **US1 (Phase 3)**: depends on Foundational. This is the MVP.
- **US2 (Phase 4)**: depends on Foundational and on US1's canvas (T037) and store wiring. It is the first story that changes the pipe.
- **US3 (Phase 5)**: depends on US1's runner (T034). Its E2E test (T055) needs the US2 side panel (T050) to type into. The scheduler itself (T053, T054, T056) can be built in parallel with US2.
- **US4 (Phase 6)**: depends on US1 (results on nodes) and on the US2 side panel (T050) for Exorcise focus. T066 also uses the T024 error kinds.
- **US5 (Phase 7)**: depends on Foundational (T027) and on the US2 ops for the round-trip property test (T068). T070 can start right after Phase 2.
- **US6 (Phase 8)**: depends on US2 (the actions to bind) and US4 (the cursed state for the axe audit).
- **Polish (Phase 9)**: depends on every story being complete. T081 and T082 need the API running.

### User Story Dependencies

```
Setup → Foundational ─▶ US1 ─┬─▶ US2 ─┬─▶ US4 ─┐
                             │        ├─▶ US5  ├─▶ US6 ─▶ Polish
                             └─▶ US3 ─┘(e2e)   │
                                               ┘
```

### Within Each User Story

- Tests are written first and MUST fail. Then the implementation makes them pass.
- Order: pure modules (`ops`, `checks`, `runner`, `scheduler`, `draft`, `fixTarget`) → stores → components → App wiring → E2E green.
- Commit after each task or logical group, using Conventional Commits, for example `feat(web): add ectoplasm edge`.

### Parallel Opportunities

- Setup: T004–T007 run in parallel after T003.
- Foundational: the tests T008–T015 all run in parallel. Then T020–T023 run in parallel (separate files). T017 → T018 → T019 run in sequence (each imports the previous one).
- US1: T030–T033 run in parallel. T035, T036, T038, T039, and T040 run in parallel after T034.
- US2: T042–T045 run in parallel. T048 and T049 run in parallel with T046.
- US3: T053–T055 run in parallel. The scheduler can be built alongside US2.
- US4: T059–T061 run in parallel.
- US5: T067–T069 run in parallel. T072 runs in parallel with T070.
- US6: T074–T076 run in parallel.
- Polish: T080, T081, T082, T086, T087, and T088 run in parallel.

---

## Parallel Example: User Story 1

```bash
# Tests together (each must fail first):
T030 src/run/runner.test.ts
T031 tests/property/runner.latest-wins.prop.test.ts
T032 src/components/canvas/PipeNode.test.tsx + src/components/OutputRegion.test.tsx
T033 tests/e2e/us1-open-and-run.spec.ts

# Then T034 src/run/runner.ts, then these components together (one file each):
T035 src/components/canvas/PipeNode.tsx
T036 src/components/canvas/EctoplasmEdge.tsx + FogOverlay.tsx
T038 src/components/ExamplePicker.tsx
T039 src/components/RunButton.tsx + TopBar.tsx
T040 src/components/OutputRegion.tsx + ItemDialog.tsx + panel/PreviewList.tsx
```

## Parallel Example: User Story 2

```bash
T042 src/editor/ops.test.ts
T043 tests/property/ops.prop.test.ts
T044 src/components/panel/SidePanel.test.tsx
T045 tests/e2e/us2-build.spec.ts
# then T046 ops.ts alongside T048 Palette.tsx and T049 fields/*.tsx
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup → Phase 2 Foundational.
2. Phase 3 US1 → **stop and validate**: open the app against the real API, run "Graveyard Shift AI News", and check that the per-node badges, the glowing edges, and the output appear within 3 clicks (Q1–Q2).

### Incremental Delivery

1. US2 (building and editing): the "possession" scene and the core of a visual pipes tool.
2. US3 (live preview): makes the editor feel alive. After this, the 30–75 s demo segment can be recorded.
3. US4 (cursed → Exorcise): the 1:15–1:45 demo scene.
4. US5 (draft, import, export): protects judges from losing work.
5. US6 (keyboard and a11y): constitution IV compliance, verified by axe.
6. Polish: mobile view-only, parity with the live API, the gate, the docs, and the Kiro mirror.

### Parallel Team Strategy

After Foundational, one developer takes US1 → US2 → US4 (the canvas and panel). A second developer takes the scheduler (US3 T053/T054/T056) and the draft module (US5 T067/T068/T070), which have no UI dependency until they are wired in. Both meet up for US6 and Polish.

---

## Notes

- [P] tasks touch different files and do not depend on unfinished tasks.
- Never edit `src/pipe/pipe.generated.ts` by hand. Regenerate it with `npm run gen:types`.
- Never copy the pipe schema. Import `packages/pipe-schema/pipe.schema.json`.
- Never use `dangerouslySetInnerHTML` (the lint rule in T004 enforces this). All feed content is text.
- No hard-coded colors in components. Use the tokens from `src/theme/tokens.ts`.
- Every effect keeps its single meaning (ectoplasm, fog, tombstone, candle). Do not reuse an effect for anything else.
- Stop at any checkpoint to validate a story on its own.
