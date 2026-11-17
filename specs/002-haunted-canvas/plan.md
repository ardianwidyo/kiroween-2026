# Implementation Plan: Haunted Canvas Pipe Editor

**Branch**: `002-haunted-canvas` | **Date**: 2026-11-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-haunted-canvas/spec.md`

## Summary

Build the visual pipe editor in `apps/web`. It is a Vite + React 18 + TypeScript
single-page app with these parts:

- **Canvas**: a React Flow (`@xyflow/react`) canvas, with custom node and edge
  components that carry the haunted effects.
- **Palette**: lists every node type. Users drag a type onto the canvas, or add it
  with the keyboard.
- **Side panel**: built from a small node type catalog. Its labels, help text,
  enums, and ranges are read straight from `packages/pipe-schema/pipe.schema.json`.
- **Live preview**: a scheduler that calls the existing `POST /api/pipes/run`.

The pipe document and its layout live in a Zustand store. Every edit is a pure,
immutable function, and `zundo` adds undo/redo. Local checks give instant problem
reports without a network call: Ajv runs on the shared schema, and a TS port of the
graph rules covers what the schema cannot express.

The scheduler waits 800 ms after the last edit, spaces runs at least 3 s apart (the
20/min limit), aborts runs that are out of date, and applies a result only to the
revision that asked for it. The draft is kept in `localStorage`, and export/import use
the same "Editor File" envelope. The envelope is needed because the pipe schema
forbids extra properties, so positions can't go inside the pipe.

Each haunted effect has exactly one meaning:

| Effect | Meaning |
|---|---|
| ectoplasm | data flowed |
| fog | running |
| tombstone + Exorcise | error with a fix |
| candle | changes not yet previewed |

Every effect has a text equivalent and a reduced-motion variant. No backend changes.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), React 18, Node.js 22 for tooling.

**Primary Dependencies**:
- canvas and layout: `@xyflow/react` 12, `@dagrejs/dagre`;
- state and data: `zustand` 5 + `zundo`, `@tanstack/react-query` 5;
- schema checks: `ajv` 8 (2020-12) + `ajv-formats`;
- styling and fonts: Tailwind CSS 3, `@fontsource/cinzel`, `@fontsource/inter`;
- build: Vite 6;
- dev only: `json-schema-to-typescript` (type generation).

**Storage**: Browser `localStorage` (one draft envelope). No server storage in this
feature.

**Testing**:
- unit and component tests: Vitest + Testing Library;
- property tests: fast-check;
- E2E: Playwright with `/api` mocked, plus one `@live` smoke test;
- accessibility: `@axe-core/playwright`;
- optional contract test against the live API.

Target: 80% line coverage on `src/`.

**Target Platform**: Current desktop Chromium, Firefox, and Safari for editing.
Phones are view-only (below 768 px).

**Project Type**: A web application: a SPA frontend that uses the existing FastAPI
backend.

**Performance Goals**:
- previews refresh ≤ 3 s after the user pauses, or ≤ 5 s if a run started in the
  previous 3 s (SC-003);
- the canvas stays smooth (60 fps pan/zoom) with 50 nodes;
- first meaningful canvas in under 2 s on a laptop over broadband;
- initial JS bundle under 350 KB gzip.

**Constraints**:
- At most 20 runs/min per IP, 256 KB body, 50 nodes / 100 edges.
- WCAG AA, reduced motion respected, all motion ≤ 600 ms.
- Preview content is untrusted and rendered as text only.
- No third-party runtime requests: fonts are self-hosted.

**Scale/Scope**: About 10 node types and 6 user stories. One screen with several
regions: top bar, palette, canvas, side panel, results, problems.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Demo-First | US1–US4 are the demo scenes ("possession", "cursed source → Exorcise"). Q16 in quickstart times the 60-second sequence | ✅ |
| II. Spec-Driven, Kiro-Native | spec → plan → tasks in `specs/002-haunted-canvas/`. Mirror to `.kiro/specs/haunted-canvas/` after `/speckit-tasks`. The design steering doc already applies to `apps/web/**` | ✅ (mirror pending, by design) |
| III. Correctness by Properties | fast-check properties for every editor op invariant, scheduler "latest revision wins", and the serialize/restore round-trip (research R15). The engine is unchanged, so its Hypothesis suite still holds | ✅ |
| IV. Haunting but Usable | Every effect has one meaning plus a text label. Contrast is measured and tested (research R12, `bloodText` added because `blood` on `raised` is 4.18:1). Full keyboard map, reduced motion, and error cards with a recovery action | ✅ |
| V. Simplicity & Zero-Friction | No signup. An example loads on first visit. No new infrastructure: same-origin `/api`, draft in the browser | ✅ |
| Hackathon: no third-party trademarks/assets | OFL fonts self-hosted. Original SVG effects. Never names the original tool | ✅ |
| Quality gates | lint + typecheck + unit + property tests are listed in quickstart as the merge gate. Generated-types check added | ✅ |

**Post-design re-check (after Phase 1)**: still passing.
- The Editor File envelope keeps the shared pipe format untouched. No schema change,
  so feature 001's contract stands.
- The only cross-feature hook is `replaceDocument(doc, {origin:"seance"})`, a small
  extension point used by feature 3.

No violations, so the Complexity Tracking table is not needed.

## Project Structure

### Documentation (this feature)

```text
specs/002-haunted-canvas/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R16
├── data-model.md        # Phase 1: editor state, ops, catalog, run view state
├── quickstart.md        # Phase 1: run + validation scenarios Q1–Q16
├── contracts/
│   ├── api-client.md    # how the editor calls and reads the 001 HTTP API
│   ├── editor-file.md   # draft / export envelope format
│   └── ui-contract.md   # regions, accessible names, effects→meaning, keyboard map
├── checklists/
│   └── requirements.md  # spec quality checklist
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
apps/web/
├── package.json
├── vite.config.ts            # /api proxy → :8000; fs.allow for ../../packages/pipe-schema
├── tailwind.config.ts        # theme built from src/theme/tokens.ts
├── playwright.config.ts
├── index.html
├── scripts/
│   └── gen-types.mjs         # schema → src/pipe/pipe.generated.ts (--check mode)
├── src/
│   ├── main.tsx
│   ├── App.tsx               # layout shell; providers
│   ├── theme/
│   │   ├── tokens.ts         # colors, glow, fog, motion durations (single source)
│   │   ├── effects.css       # ectoplasm / fog / tombstone / candle / materialize + reduced-motion
│   │   └── useReducedMotion.ts
│   ├── pipe/
│   │   ├── pipe.generated.ts # GENERATED, do not edit
│   │   ├── schema.ts         # imports pipe.schema.json; compiled Ajv validator; field metadata lookup
│   │   ├── catalog.ts        # node type catalog (kind, inputs, defaults, fields)
│   │   └── checks.ts         # local checks → ValidationIssue-shaped problems
│   ├── editor/
│   │   ├── ops.ts            # pure immutable edit operations + canConnect
│   │   ├── layout.ts         # dagre auto-layout
│   │   ├── store.ts          # editorStore (zustand + zundo)
│   │   ├── draft.ts          # Editor File envelope: serialize / parse / localStorage
│   │   └── keyboard.ts       # canvas key bindings
│   ├── run/
│   │   ├── client.ts         # typed fetch for /api/pipes*, response guards
│   │   ├── guards.ts         # isRunResult, isErrorBody, isPipeSummaryList
│   │   ├── runner.ts         # runOnce: abort in-flight + revision gate → runStore
│   │   ├── scheduler.ts      # debounce + spacing + backoff/cooldown; calls runner
│   │   ├── store.ts          # runStore
│   │   ├── display.ts        # report → display status, edge flowing
│   │   └── fixTarget.ts      # error/issue → field to focus
│   ├── components/
│   │   ├── TopBar.tsx  RunButton.tsx  ExamplePicker.tsx  FileMenu.tsx
│   │   ├── Palette.tsx
│   │   ├── canvas/  PipeCanvas.tsx  PipeNode.tsx  EctoplasmEdge.tsx  FogOverlay.tsx  ConnectDialog.tsx
│   │   ├── panel/   SidePanel.tsx  fields/*.tsx  ConnectionsSection.tsx  PreviewList.tsx
│   │   ├── TombstoneCard.tsx
│   │   ├── OutputRegion.tsx  ProblemsRegion.tsx  ItemDialog.tsx  Announcer.tsx
│   │   └── ConfirmDialog.tsx
│   └── lib/
│       ├── text.ts           # stripTags, truncate (plain text only)
│       └── safeUrl.ts        # http/https-only link check
└── tests/
    ├── fixtures/pipes/       # broken pipes for checks + parity (cycle.json, arity.json, …)
    ├── property/             # fast-check suites (ops, draft round-trip, scheduler)
    ├── contract/             # parity with live /api/pipes/validate (skipped without PHANTOM_API_URL)
    └── e2e/                  # Playwright specs per user story + axe audit + @live smoke
```

Unit tests sit next to the code as `*.test.ts(x)`, following `.kiro/steering/structure.md`.

**Structure Decision**: A web application. The new frontend goes in the existing
empty `apps/web/`, and the backend in `apps/api/` is used as it is. The shared
contract stays in `packages/pipe-schema/`. The web app imports the schema file
directly for Ajv and for type generation, and never copies it.

## Notes for `/speckit-tasks`

- **Suggested order**:
  1. scaffold;
  2. tokens + effects;
  3. `pipe/` (types, schema, catalog, checks);
  4. `editor/ops` with property tests;
  5. canvas viewer + Run (**US1, the MVP**);
  6. palette, side panel, and connecting (US2);
  7. scheduler (US3);
  8. errors + Exorcise (US4);
  9. draft/import/export (US5);
  10. keyboard + a11y audit (US6);
  11. mobile view-only.
- Follow TDD where the logic is pure (`ops`, `checks`, `scheduler`, `draft`,
  `display`, `fixTarget`, `guards`).
- Afterwards, update `docs/DEMO_SCRIPT.md` (canvas slice), `.kiro/steering/tech.md`
  (add dagre, zundo, Ajv, fonts), and mirror this feature to
  `.kiro/specs/haunted-canvas/`.
- Serving `apps/web/dist` from the API container in production is a deployment task.
  It is out of scope here, but it must use the same origin so that `/api` keeps
  working without CORS.
