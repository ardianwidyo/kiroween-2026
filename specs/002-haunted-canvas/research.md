# Research: Haunted Canvas Pipe Editor

Phase 0 output for [plan.md](plan.md). Each entry records a decision, the reason for
it, and the alternatives that were considered. The stack defaults come from
`.kiro/steering/tech.md`. Items below either confirm a default or settle a question
that the steering doc leaves open.

## R1. App shell and build

- **Decision**: Vite 6 + React 18 + TypeScript 5 (strict, `noUncheckedIndexedAccess`)
  in `apps/web`, with npm as a standalone package (its own `package.json` and
  lockfile). In dev, Vite proxies `/api` to `http://localhost:8000`, so the browser
  sees one origin.
- **Rationale**: This matches the steering doc. With the proxy, the API's CORS setting
  is not needed in dev, and production can serve `dist/` from the same origin as the
  API. A JS workspace tool (pnpm/turbo) adds setup for a single JS package and gives
  nothing back.
- **Alternatives**: Next.js (SSR is not needed, and it is heavier to containerize);
  React 19 (the steering doc pins 18, and the React Flow 12 docs and examples target
  18 first).

## R2. Node canvas

- **Decision**: `@xyflow/react` 12. Each node type has its own custom node component.
  A single custom edge component draws the "ectoplasm" state.
  `isValidConnection` runs the same graph rules as the local checks (R5), so a
  connection that is not allowed is refused before it is created (FR-008).
- **Rationale**: The steering doc names it. It has built-in pan/zoom/fit-view
  (FR-001), drag-and-drop from outside the canvas through `screenToFlowPosition`
  (FR-006), and keyboard focus and selection on nodes. React Flow handles only what
  is drawn. The pipe document stays in our own store (R4).
- **Alternatives**: Rete.js (smaller ecosystem, harder to theme); a hand-built SVG
  canvas (we would have to build pan/zoom/handles ourselves, and the time is not
  there).

## R3. Automatic layout (FR-004)

- **Decision**: `@dagrejs/dagre`, left-to-right ranks. It runs only when a pipe has no
  saved layout, or when the user picks "Tidy up".
- **Rationale**: About 30 KB, synchronous, and deterministic. The graphs have at most
  50 nodes, which is well within its range.
- **Alternatives**: `elkjs` (better routing, but about 1.4 MB and async); a hand-written
  layered layout (not worth writing).

## R4. State, immutability, undo/redo (FR-012, FR-019)

- **Decision**: Zustand stores:
  - `editorStore`: the pipe document, the layout, the selection, and two revision
    counters (`revision` for autosave, `previewRevision` for runs). Updates go through `zundo` (temporal middleware, limit 50).
  - `runStore`: the latest run result, the revision it belongs to, the run phase, and
    the last service error.

  Every edit is a pure function `(state, action) → newState` in `src/editor/ops.ts`.
  These functions never mutate their input. Undo/redo tracks only `{pipe, layout}`, so
  selection and run results are never part of history.
- **Rationale**: Pure ops can be property-tested (Constitution III) and follow the
  user's rule of never mutating objects. zundo keeps the 50-step history with no
  custom code.
- **Alternatives**: Redux Toolkit (more ceremony for the same result); an undo stack
  written by hand (zundo already exists and is tested).

## R5. Local checks and parity with the service (FR-011, FR-024, SC-007)

- **Decision**: The local checks have two layers. They return the service's
  `ValidationIssue` shape `{code, message, nodeId?, edge?, path?}`.
  1. **Schema**: Ajv 8 (`ajv/dist/2020`, with `ajv-formats`) compiles
     `packages/pipe-schema/pipe.schema.json` at build time. It is imported directly,
     never copied.
  2. **Graph rules**: a small TS port of the rules that the schema cannot express:
     - `duplicate_node`, `unknown_node`, `duplicate_edge`, `self_loop`, `cycle`;
     - `arity` (from the node type catalog), `output_count`, `too_many_sources`;
     - `invalid_date`, with the same rule as the service: `from`/`to` must each be an
       ISO 8601 date-time or an ISO 8601 duration (such as `-P3D`), and `from` ≤ `to`
       when both are date-times.

  The local checks do **not** compile regular expressions. JavaScript and RE2 accept
  different patterns. For example, JS accepts lookaround, which RE2 refuses. Pattern
  validity therefore always comes from the service: the run returns `422` with
  `invalid_regex`, and that issue is shown on the node.
- **Parity check**: a contract test runs a shared fixture corpus through both checks
  and requires the same set of `(code, nodeId)` pairs for every fixture.
  - The corpus is the 3 examples plus a folder of broken pipes in
    `apps/web/tests/fixtures/pipes/`.
  - The test calls a running API, so it is skipped when `PHANTOM_API_URL` is unset.
  - Excluded case: a pattern the service rejects as `invalid_regex`. There the local
    checks report nothing (see above), so the two sides differ by design.

  A fast-check property adds a second guarantee: every document that the editor ops
  can produce is either accepted by Ajv, or flagged by the local checks with the exact
  issue (SC-007).
- **Rationale**: Feedback is instant, with no network call for each keystroke, and
  `POST /validate` (60/min) is never on the hot path. A single schema file means the
  two checks cannot drift on shape.
- **Alternatives**: Calling `POST /api/pipes/validate` on every edit (rate-limited,
  and adds latency); a WASM build of RE2 for regex parity (adds about 300 KB for one
  rare case).

## R6. TypeScript types from the schema

- **Decision**: `json-schema-to-typescript` generates `src/pipe/pipe.generated.ts`
  from the schema. There are two scripts:
  - `npm run gen:types` writes the file;
  - `npm run gen:types -- --check` exits 1 when the file is stale (the same pattern as
    `engine.schema_check`).

  The node type catalog (R7) is typed against the generated union.
- **Rationale**: The steering doc says "Both apps generate types from it; never
  duplicate the shape by hand."
- **Alternatives**: Writing Zod schemas by hand (duplicates the shape); `quicktype`
  (its output for 2020-12 `oneOf` with `const` discriminators is worse).

## R7. Settings side panel (FR-010, FR-011)

- **Decision**: A small node type catalog (`src/pipe/catalog.ts`) gives, for each
  type:
  - its kind, its input count (`0`, `1`, or `2+`), and its default `config`;
  - its palette text;
  - the ordered list of fields to show, each tagged with a widget kind (`url`, `text`,
    `select`, `number`, `toggle`, `keyValue`, `opsList`, `fieldMap`).

  Labels, help text, enums, and min/max are **read from the schema** at module load,
  by looking up each field's `$defs` entry. So the description shown is the
  schema's description. When the panel checks the node, it maps Ajv errors back to
  fields through `instancePath`.
- **Rationale**: Ten node types with simple configs fit in one small, typed table. A
  generic JSON-schema form library would need heavy theming for the haunted look and
  makes keyboard and ARIA control harder.
- **Alternatives**: `@rjsf/core` (theming, plus `oneOf` handling that is awkward for
  the `map` ops list); one form component written by hand per node type (text drifts
  away from the schema).

## R8. Live preview scheduling (FR-015, FR-019, FR-025, SC-003)

- **Decision**: A scheduler with these rules:
  - Every committed change to the pipe bumps `previewRevision`. Layout-only changes (moving a node) do not, so dragging never triggers a run.
  - When live preview is on and the local checks pass, a trailing debounce of
    **800 ms** fires.
  - Runs are also spaced at least **3 s** apart (about 20 per minute, the service
    limit). An edit made inside the 3 s window schedules one trailing run at the
    window's end. Nothing is queued beyond that.
  - At most one request is in flight. A newer `previewRevision` aborts the older request
    (`AbortController`).
  - Whatever happens to aborts, a response is applied only if its
    `previewRevision === editorStore.previewRevision`.

  When the service answers 429, live preview pauses for the `Retry-After` time (or
  60 s if there is no header) and shows a countdown. Network errors back off
  exponentially (2 s, 4 s, 8 s, at most 30 s) and never retry on a tight loop.
  Text inputs commit on change. The debounce absorbs bursts of typing, so one burst
  makes one run (US3-2).
- **Rationale**: SC-003 asks for previews within 3 s of the pause: 0.8 s of debounce
  plus about 1–2 s of run time. When a run started in the 3 s before the pause, the
  spacing can delay the next run by up to 2.2 s more, which is why SC-003 allows 5 s in
  that case. Spacing runs keeps normal editing under the 20/min limit.
- **Alternatives**: A run on every keystroke (breaks the rate limit); a polling queue
  on the server (adds infrastructure for no gain).

## R9. Data fetching

- **Decision**: TanStack Query 5:
  - `useQuery` for `GET /api/pipes` and `GET /api/pipes/{id}`, with
    `staleTime: Infinity`, because the examples are static.
  - The run goes through a plain typed client function that the scheduler (R8) calls.
    It does not use `useMutation`, so cancelling and the revision check stay in one
    place.

  All responses are checked at the boundary: the RunResult and the error body each
  have a small runtime guard. A body that is not the expected shape becomes a
  friendly "The spirits answered in tongues" error. It is never trusted.
- **Rationale**: Follows the steering doc, and follows the user's rule to check
  external data at system boundaries.
- **Alternatives**: SWR (the steering doc names TanStack); plain `fetch` everywhere
  (we would lose cache and dedupe for the examples).

## R10. Keeping work locally (FR-026–FR-028)

- **Decision**:
  - **Draft**: stored in `localStorage` under the key `phantom-pipes:draft:v1`, as an
    **Editor File** envelope ([contracts/editor-file.md](contracts/editor-file.md)).
    It is written with a 500 ms debounce after commits. All access is wrapped in
    try/catch, and the editor still works when storage is unavailable.
  - **Export**: a download of the same envelope as `<pipe-id>.pipe.json`.
  - **Import**: accepts either the envelope or a plain pipe document.
  - **Restore and import**: both go through the same checks (envelope shape → Ajv on
    `pipe` → layout ids ⊆ node ids). If the checks fail, the editor falls back to an
    example and shows a message.
- **Rationale**: The pipe schema has `additionalProperties: false` at every level,
  so positions **cannot** live inside the pipe document. An envelope keeps the pipe
  byte-for-byte in the shared format (FR-013), while layout travels with it. A plain
  pipe still imports, and gets an automatic layout.
- **Alternatives**: Adding an optional `ui` property to the schema (a schema change
  that every consumer has to ignore, and it touches feature 001's contract); IndexedDB
  (more than one small JSON blob needs).

## R11. Rendering untrusted preview content (FR-021)

- **Decision**: Preview and output fields are rendered as React text children only,
  never with `dangerouslySetInnerHTML`. Summaries often contain HTML from feeds. They
  are shown as text after a plain tag strip (`DOMParser` →
  `textContent`), which never runs scripts or loads resources. The text is shortened
  to 200 characters, and an "Open item" dialog shows the full fields as text.
  - A link becomes `<a target="_blank" rel="noopener noreferrer nofollow">` only
    when `new URL(v).protocol` is `http:` or `https:`. Otherwise it is shown as plain
    text.
  - Extra fields are shown as key/value text, capped at 20 keys.
- **Rationale**: Feed content is attacker-controlled. Rendering it as text removes
  the XSS class completely, and it fits the user's security rules.
- **Alternatives**: DOMPurify plus rich HTML (larger attack surface for little demo
  value).

## R12. Haunted design system (FR-029–FR-032)

- **Decision**: Tokens live in `src/theme/tokens.ts`, as in the steering doc. They are
  the single source for the Tailwind theme (`tailwind.config.ts` imports them) and
  for the CSS custom properties. Colors:

  | Token | Value | Use |
  |---|---|---|
  | crypt | `#0B0A10` | app background |
  | surface | `#16131F` | panels |
  | raised | `#221D2E` | node cards |
  | bone | `#EDE6D6` | main text |
  | mist | `#A9A1B8` | secondary text |
  | ectoplasm | `#7CFFB2` | success, flow |
  | pumpkin | `#FF8A3D` | focus ring, unsaved candle |
  | blood | `#E5484D` | error borders and icons |
  | bloodText | `#FF6B6F` | error text on `raised` |

  The contrast of every pair was measured:
  - bone on crypt 15.9:1, bone on raised 13.2:1;
  - mist on raised 6.6:1;
  - blood on surface 4.68:1;
  - blood on raised 4.18:1. This fails, so `bloodText` (5.91:1) is used for error
    text on cards.

  A unit test calculates every declared text/background pair and fails below 4.5:1.

  **Effects** (each one has one meaning, from the steering design doc):

  | Effect | How it is built | Meaning |
  |---|---|---|
  | ectoplasm | animated `stroke-dashoffset` on edges with `count > 0` and a success source, plus a soft glow on success nodes | data flowed |
  | fog | an SVG `feTurbulence` overlay, 30% opacity, `pointer-events: none` | run in progress |
  | tombstone | a clip-path card with a crack SVG, the error message, and an **Exorcise** button | error with a fix action |
  | candle | the flame on the Run button flickers | `previewRevision` ≠ the result's `resultRevision` |

  All animation lasts 600 ms or less per cycle. A single `@media
  (prefers-reduced-motion: reduce)` block, plus a `useReducedMotion` hook for JS,
  turns every effect into a static one: a solid glow, a static fog tint, a static
  flame. Every status also has a text badge and an icon (FR-030).
- **Fonts**: both are self-hosted through `@fontsource` (OFL), with no runtime call to a
  third-party CDN:
  - **Cinzel** (display headings only; a classical serif that stays readable);
  - **Inter** (body text and UI).
- **Alternatives**: Creepster/Nosifer (hard to read at UI sizes, and the
  constitution says "never hide function"); Google Fonts CDN (adds a runtime
  third-party request).

## R13. Fix action ("Exorcise") field targeting (FR-022)

- **Decision**: A pure function `fixTarget(nodeType, issueOrErrorCode, path?) →
  fieldKey`:
  - source runtime errors (`fetch_failed`, `http_status`, `timeout`, `too_large`,
    `blocked_url`, `parse_error`) → `url`;
  - `invalid_regex` → `value`;
  - `invalid_date` → `from`, or `to` if the path says so;
  - `schema` → the first segment of `path` under `config/`;
  - `arity`, `output_count`, `unknown_node` → no field. The node is selected and
    the "Connections" section of the panel gets focus;
  - any other case → the first field.

  The run's `hint` is shown under the field that has focus.
- **Rationale**: This puts the user on the exact control to change, which is what the
  demo scene needs.

## R14. Keyboard and screen reader (FR-033, FR-034)

- **Decision**:
  - **Palette**: items are buttons. Enter adds the node next to the selected node (or
    in the middle of the view) and moves focus to it.
  - **Canvas**: React Flow's node focus and selection, plus our own key bindings:
    - arrow keys move between nodes along the edges (← upstream, → downstream,
      ↑/↓ siblings);
    - Shift+arrows nudge the focused node;
    - Delete removes it;
    - `C` opens a "Connect to…" listbox of the targets allowed by `isValidConnection`;
    - `Ctrl/⌘+Z` undoes and `Ctrl/⌘+Shift+Z` redoes;
    - `Ctrl/⌘+Enter` runs the pipe.

  Each node has `aria-label="{label} — {type}, {status}, {count} items"`. One
  `aria-live="polite"` region announces run phases and results.
- **Rationale**: React Flow alone gives focus and selection, but not keyboard
  connecting. The listbox avoids drag-only interaction.

## R15. Testing strategy

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest + Testing Library | catalog, fixTarget, sanitizers, guards, scheduler with fake timers, components |
| Property | fast-check | ops never mutate their input; `addEdge` never creates a cycle or breaks arity; delete node ⇒ no dangling edges; undo∘do = identity; serialize→restore round-trip; editor-made documents pass Ajv or are flagged (SC-007); scheduler: only the latest revision is applied (SC-005) |
| Contract | Vitest against a live API (optional) | local checks vs service parity on the fixture corpus; RunResult guard accepts real responses |
| E2E | Playwright, `page.route` mocking `/api` | US1–US6 flows, stale-response race, 429 handling, reload restore |
| A11y | `@axe-core/playwright` | zero violations on the editor in idle, running, and error states (SC-008) |
| Live smoke | Playwright, one test tagged `@live` against a real API | open example → run → output count > 0 |

Coverage target is 80% lines for `src/` (Vitest v8 coverage). Generated files and
`main.tsx` are excluded.

## R16. Mobile view-only (FR-035)

- **Decision**: Below 768 px wide, the palette and settings forms are not rendered.
  Nodes are not draggable or connectable (`nodesDraggable={false}`,
  `nodesConnectable={false}`). Results open as a bottom sheet. Pan, zoom, picking an
  example, and Run still work.
- **Rationale**: This matches the product non-goal "Mobile-first editing". The
  tombstone URL demo scene opens on a phone.

## Open items

None. Every item marked NEEDS CLARIFICATION in the Technical Context is settled above.
