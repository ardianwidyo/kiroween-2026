# Requirements: Haunted Canvas

Mirrors `specs/002-haunted-canvas/spec.md`. Format: EARS ("WHEN … THE SYSTEM SHALL …").
"THE SYSTEM" here is the web editor in `apps/web`. The engine and API from
`pipe-engine` are used unchanged.

## US1 — Open an example pipe and see it work (P1, MVP)

- **R1.1 (FR-001)** THE SYSTEM SHALL show a pipe as a graph of nodes and connections on a canvas that can be panned and zoomed, with a control that fits the whole pipe into view.
- **R1.2 (FR-002)** WHEN a visitor opens the editor for the first time, THE SYSTEM SHALL list the three example pipes and show one of them on the canvas without any user action.
- **R1.3 (FR-003)** THE SYSTEM SHALL let the user open any example pipe, or start a new empty pipe, at any time.
- **R1.4 (FR-004)** WHEN a pipe has no saved node positions, THE SYSTEM SHALL arrange its nodes so that data flows in one direction and no nodes overlap.
- **R1.5 (FR-014)** WHEN the user presses Run, THE SYSTEM SHALL run the current pipe; WHILE the pipe has no source node, THE SYSTEM SHALL disable Run.
- **R1.6 (FR-017)** WHEN a run result arrives, THE SYSTEM SHALL show each node's status, item count and whether its list was cut short, and the selected node's side panel SHALL show its preview of up to 5 items.
- **R1.7 (FR-018)** WHEN a run result arrives, THE SYSTEM SHALL list the final output with each item's title, link, date and summary, plus the total count.
- **R1.8 (FR-021)** THE SYSTEM SHALL render preview and output content as plain text only, and SHALL open a link only when the user clicks it, in a new tab, and only for http(s) addresses.
- **R1.9 (SC-001)** WHEN a first-time visitor opens the product, THE SYSTEM SHALL let them see an example pipe run with per-node previews within 3 clicks and 15 seconds.

## US2 — Build or change a pipe visually (P1)

- **R2.1 (FR-005)** THE SYSTEM SHALL provide a palette listing every supported node type, grouped by kind (source, operator, output), each with a short description.
- **R2.2 (FR-006)** WHEN the user drags a node type onto the canvas, or activates it in the palette with the keyboard, THE SYSTEM SHALL add that node.
- **R2.3 (FR-007)** WHEN a node is added, THE SYSTEM SHALL give it the catalog defaults and a unique, readable id (for example `filter`, `filter-2`), and SHALL let the user change its display label.
- **R2.4 (FR-008)** WHEN the user connects two nodes, THE SYSTEM SHALL refuse a connection that creates a loop, links a node to itself, gives a single-input node a second input, starts at the output, or ends at a source, and SHALL say why.
- **R2.5 (FR-009)** WHEN a merge node is selected, THE SYSTEM SHALL show the order of its inputs and let the user change it.
- **R2.6 (FR-010)** WHEN a node is selected, THE SYSTEM SHALL open a side panel with all of that type's settings as labelled fields with help text, using the shared schema's required fields, allowed values and ranges.
- **R2.7 (FR-011)** WHEN a setting value is invalid, THE SYSTEM SHALL report it next to the field while the user edits, and SHALL mark the node "Needs attention" on the canvas until it is fixed.
- **R2.8 (FR-012)** THE SYSTEM SHALL let the user move, delete and duplicate nodes, delete connections, and undo or redo at least the last 50 changes. WHEN the user deletes the only output node, THE SYSTEM SHALL refuse and say why.
- **R2.9 (FR-013, SC-007)** THE SYSTEM SHALL produce only pipe documents in the shared format, and WHEN the editor shows a pipe as valid, the service SHALL NOT reject it for format reasons.
- **R2.10 (SC-002)** THE SYSTEM SHALL let a first-time user build and run a 4-node pipe (source, filter, limit, output) from an empty canvas in under 2 minutes.

## US3 — Live preview while editing (P1)

- **R3.1 (FR-015)** WHILE live preview is on (the default) and the pipe passes local checks, WHEN the user pauses editing, THE SYSTEM SHALL run the pipe once for the whole burst of changes.
- **R3.2 (FR-016)** WHEN the user turns live preview off, THE SYSTEM SHALL run the pipe only when Run is pressed.
- **R3.3 (FR-019, SC-005)** WHEN a result arrives for an older version of the pipe, THE SYSTEM SHALL ignore it and show only the result for the latest version.
- **R3.4 (FR-020)** WHEN the pipe changes, THE SYSTEM SHALL mark existing previews as out of date until a newer result arrives.
- **R3.5 (SC-003)** WHEN sources respond normally, THE SYSTEM SHALL show refreshed previews within 3 s of the pause, or within 5 s if a run started in the 3 s before the pause.
- **R3.6 (US3-3)** WHILE local problems exist, THE SYSTEM SHALL NOT start a live run.

## US4 — Understand and fix a broken node (P2)

- **R4.1 (FR-022, SC-004)** WHEN a node fails in a run, THE SYSTEM SHALL show a tombstone card with the run's message and any hint, plus an Exorcise action that opens the side panel on that node with the most relevant field focused; the healthy part of the output SHALL still be shown.
- **R4.2 (FR-023)** WHEN a node has no input because of an upstream failure, THE SYSTEM SHALL mark it as such and name the node that caused it.
- **R4.3 (FR-024)** WHEN the service rejects a pipe before running, THE SYSTEM SHALL list every problem in plain language, mark the nodes it names, and select a problem's node when the problem is chosen.
- **R4.4 (FR-025)** WHEN the service is unreachable, times out, refuses the pipe as too large, or refuses a run for too many requests, THE SYSTEM SHALL show a friendly message that says what to do next, SHALL keep the canvas unchanged, and SHALL NOT retry in a tight loop.

## US5 — Keep working without losing changes (P2)

- **R5.1 (FR-026, SC-006)** WHEN the page is reloaded, THE SYSTEM SHALL restore the current pipe with all its nodes, connections, settings and positions.
- **R5.2 (FR-027)** WHEN the user opens an example, starts new, or imports while there are changes, THE SYSTEM SHALL ask for confirmation first.
- **R5.3 (FR-028)** THE SYSTEM SHALL let the user export the current pipe as a file and import a pipe file. WHEN an imported or restored pipe fails the shared format check, THE SYSTEM SHALL reject it with a reason and offer the examples.

## US6 — Use the canvas with a keyboard (P3)

- **R6.1 (FR-033)** THE SYSTEM SHALL make adding, selecting, moving between nodes, connecting, deleting, editing settings, running and opening previews possible with the keyboard alone, with a visible focus indicator.
- **R6.2 (FR-034)** THE SYSTEM SHALL expose each node's name, type, status and item count to assistive technology, and SHALL announce run status changes.
- **R6.3 (SC-008)** WHEN an automated accessibility check runs on the editor, THE SYSTEM SHALL have zero contrast or keyboard-access violations.

## Cross-cutting — Haunted design system and layout

- **R7.1 (FR-029)** THE SYSTEM SHALL give each effect exactly one meaning: green glow = data flowed; drifting fog = run in progress; cracked tombstone with Exorcise = error with a fix; flickering candle on Run = changes not yet previewed.
- **R7.2 (FR-030)** THE SYSTEM SHALL also show every status as a text label or icon, never by color or motion alone.
- **R7.3 (FR-031)** THE SYSTEM SHALL meet WCAG AA contrast (≥ 4.5:1 for normal text) and keep every animation at 600 ms or less. WHILE the system asks for reduced motion, THE SYSTEM SHALL replace all animation with static equivalents.
- **R7.4 (FR-032)** THE SYSTEM SHALL use only permissively licensed fonts and assets, self-hosted, and SHALL NOT use third-party trademarks or the original tool's branding.
- **R7.5 (FR-035)** WHILE the screen is narrower than 768 px, THE SYSTEM SHALL offer view, pan, zoom, run and results only, and hide the editing controls.
- **R7.6 (SC-009)** THE SYSTEM SHALL support the sequence "open example → edit a node → see preview → break a source → Exorcise" in under 60 seconds on camera.

## Edge cases

- **E1** WHEN a node is not connected to the output, THE SYSTEM SHALL show it as "Not part of the run" with no preview.
- **E2** WHEN a merge has fewer than two inputs or the output has no input, THE SYSTEM SHALL show it as invalid before any run, telling the user what to connect.
- **E3** WHILE a run takes a long time, THE SYSTEM SHALL keep the running indicator visible and keep editing available.
- **E4** WHEN a preview item has very long text or many extra fields, THE SYSTEM SHALL shorten it, offer the full item, and keep the node card a fixed size.
- **E5** WHEN the user renames a node to an id already in use, THE SYSTEM SHALL refuse.
