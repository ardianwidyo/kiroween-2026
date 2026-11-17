# Quickstart: Haunted Canvas Pipe Editor

This guide checks that the editor works from start to finish. Details are in the
other design files:
- the shapes are in [data-model.md](data-model.md);
- the API handling is in [contracts/api-client.md](contracts/api-client.md);
- the UI names and keys are in [contracts/ui-contract.md](contracts/ui-contract.md).

## Prerequisites

- Node.js 22+, npm 11+.
- The API from feature 001 (`uv` and Python 3.12). Use it for the live scenarios. The
  mocked E2E suite runs without it.

## Setup and run

```bash
# Terminal 1: engine API on :8000 (from the repo root)
uv run fastapi dev apps/api/server/main.py   # serves on :8000 (same as 001 quickstart)

# Terminal 2: editor on :5173 (proxies /api to :8000)
cd apps/web
npm install
npm run gen:types        # generate the TS types from packages/pipe-schema/pipe.schema.json
npm run dev
```

Open http://localhost:5173.

## Automated checks (the merge gate, Constitution §Quality Gates)

```bash
cd apps/web
npm run gen:types -- --check   # generated types match the schema
npm run lint                   # ESLint + Prettier
npm run typecheck              # tsc --noEmit (strict)
npm test -- --coverage         # Vitest unit + fast-check property tests, ≥ 80% lines
npx playwright install chromium
npm run e2e                    # Playwright with /api mocked, plus the axe audit
PHANTOM_API_URL=http://localhost:8000 npm run test:contract   # optional: parity with the live API
PHANTOM_API_URL=http://localhost:8000 npm run e2e -- --grep @live  # optional: live smoke test
```

## Manual scenarios

| # | Steps | Expected | Covers |
|---|---|---|---|
| Q1 | Open the app in a private window | The example picker lists 3 pipes. "Graveyard Shift AI News" is on the canvas, arranged left to right, with no overlaps | US1-1, FR-002, FR-004 |
| Q2 | Press **Run** | Fog over the canvas, then each node shows a status badge and a count, the edges glow, and the Output region lists ≤ 10 items. All of this within 3 clicks of opening the app | US1-2/3, SC-001 |
| Q3 | Pick **New**, then drag *RSS / Atom feed*, *Filter*, and *Limit* from the palette, and connect feed → filter → limit → output | Each node appears where it was dropped, with a unique id. The connections are created | US2-1/2 |
| Q4 | Try to connect limit → feed, and output → filter | Both are refused with "Sources don't take inputs" and "The output is the end of the pipe" | FR-008 |
| Q5 | Select the feed, enter `https://hnrss.org/frontpage`. Select the filter, type `AI` quickly, and wait | The candle flickers while you type. After the pause there is exactly one run, and the previews update within about 3 s. Then change the filter again within 3 s of that run starting, and pause: the previews update within 5 s of the pause | US3-1/2, SC-003 |
| Q6 | Set the limit to `-1` | The field shows "must be ≥ 0", the node shows "Needs attention", no run happens, and the old previews are dimmed | US2-4, US3-3 |
| Q7 | Back on Graveyard Shift: change the `hn` URL to `https://hnrss.org/does-not-exist-404` | `hn` becomes a cracked tombstone with "Source 'Hacker News' returned 404 Not Found". The merge shows "1 cursed upstream". The output still has the arXiv items | US4-1, SC-004 |
| Q8 | Press **Exorcise** on the tombstone | The side panel opens on `hn`, the URL field has focus, and the hint is shown under it | US4-2, FR-022 |
| Q9 | Add an edge that would create a loop through import: import `apps/web/tests/fixtures/pipes/cycle.json` | Refused locally, or listed in Problems with the nodes named. Clicking a problem selects its node | US4-3, FR-024 |
| Q10 | Make changes and reload the page | The same nodes, edges, settings, and positions come back, with "Restored draft from …" | US5-1, SC-006 |
| Q11 | **Export**, then **New** (confirm the prompt), then **Import** the exported file | The pipe is identical. A random `.txt` file is refused with a reason | US5-2/3 |
| Q12 | Keyboard only: Tab to the palette, Enter on *Limit*, `C` → pick Output, Enter → set the count, Ctrl+Enter | The node is added, connected, and configured, and the run is announced. Focus is visible at every step | US6, SC-008 |
| Q13 | Turn on OS "reduce motion" and repeat Q2 | The same meanings are shown with no animation | FR-031 |
| Q14 | Narrow the window below 768 px | The palette and forms are hidden. Pan, zoom, Run, and Output still work | FR-035 |
| Q15 | Press Run more than 20 times in a minute (or let the mocked E2E return 429) | A friendly "Too many summonings" message with a countdown. The canvas is unchanged and there is no retry storm | FR-025 |
| Q16 | Record the 60-second demo sequence: open example → edit a node → see the preview → break a source → Exorcise | It fits in under 60 s | SC-009 |

## Last verified

Automated gate, run on 2026-11-17 from `apps/web` (API on :8000 for the live checks):

| Check | Result |
|---|---|
| `npm run gen:types -- --check` | pass |
| `npm run lint` / `npm run typecheck` | pass |
| `npm test -- --coverage` | 95 tests pass, 87% lines (gate is 80%) |
| `npm run e2e` | 8 of 8 specs pass, including US6 with zero axe violations |
| `npm run test:contract` | 17 of 17 pass (local checks match `/api/pipes/validate`) |
| `npm run e2e -- --grep @live` | pass |
| Initial JS bundle | 208 KB gzip (limit 350 KB) |
| Fonts and assets | listed with licenses in `apps/web/ASSETS.md` (OFL-1.1, own work) |

Manual scenarios, run by the author against the real API on 2026-11-17:

| Check | Result |
|---|---|
| Q1–Q16 | all pass |
| Q16, the 60 s demo sequence (SC-009) | about 50 s (limit 60 s) |
| SC-002, building a 4-node pipe from an empty canvas (limit 2 min) | not timed separately |
