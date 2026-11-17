# Feature Specification: Haunted Canvas Pipe Editor

**Feature Branch**: `002-haunted-canvas`

**Created**: 2026-11-17

**Status**: Draft

**Input**: User description: "React Flow editor in apps/web; drag nodes from a palette, connect them, edit params in a side panel, live preview per node via POST /pipes/run, haunted design system."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open an example pipe and see it work (Priority: P1)

A first-time visitor (for example, a hackathon judge) opens the product and lands on a
visual canvas. They pick one of the example pipes, see it laid out as connected nodes,
run it, and see a small sample of items on every node and the final result list.

**Why this priority**: This is the shortest path to the product's value and the
constitution's "seed pipes on first visit" and "demo-first" rules. It needs only
loading, displaying, and running a pipe, with no editing.

**Independent Test**: On a fresh browser, open the product, pick an example pipe, run
it, and check that every node shows its status and item count, that selecting a node
shows its preview, and that the final
output list is visible, all within 3 clicks of opening the product.

**Acceptance Scenarios**:

1. **Given** a visitor opening the product for the first time, **When** the page
   loads, **Then** the three example pipes are offered and one of them is already
   shown on the canvas as connected nodes.
2. **Given** an example pipe on the canvas, **When** the visitor runs it, **Then** a
   running indicator appears, and when the run ends each node shows its status and its
   item count, selecting a node shows a preview of up to 5 of its items, and the final
   output list is shown.
3. **Given** a successful run, **When** the visitor looks at the connections, **Then**
   connections that carried data are visibly marked as "flowing", and connections out
   of nodes that failed or were skipped are not.

---

### User Story 2 - Build or change a pipe visually (Priority: P1)

A curator builds a pipe without writing anything by hand. They drag source and
operator nodes from a palette onto the canvas, connect them, and change each node's
settings in a side panel (for example, a feed address, a filter word, a sort field, a
limit number).

**Why this priority**: This is the "possession" step in the demo story and the core
of a visual pipes tool. Without it the product is only a viewer.

**Independent Test**: Starting from an empty canvas, build source → filter → limit →
output using only the palette, connections, and side panel, run it, and check the
output matches the settings entered.

**Acceptance Scenarios**:

1. **Given** the palette, **When** the user drags a node type onto the canvas, **Then**
   a new node of that type appears where it was dropped, with default settings and a
   unique name.
2. **Given** two nodes on the canvas, **When** the user drags from one node's output to
   another node's input, **Then** a connection is created. A connection that would
   create a loop, or give a single-input node a second input, is refused with a short
   explanation.
3. **Given** a selected node, **When** the user changes a setting in the side panel,
   **Then** the node on the canvas reflects the change and the pipe is marked as having
   changes not yet previewed.
4. **Given** a setting with an invalid value (for example, a negative limit or a broken
   pattern), **When** the user enters it, **Then** the side panel shows the problem next
   to that field and the node is marked as invalid on the canvas.
5. **Given** a selected node or connection, **When** the user deletes it, **Then** it is
   removed together with any connections attached to it. The pipe's only output node
   cannot be deleted; the user is told to add another output first.
6. **Given** the user has made changes, **When** they undo, **Then** the last change is
   reversed; redo re-applies it.

---

### User Story 3 - Live preview while editing (Priority: P1)

As the user edits, previews on every node refresh on their own shortly after they
stop changing things, so they can see the effect of each change without pressing a
button.

**Why this priority**: "Live preview updates per node" is a named step of the demo
story and is what makes a visual editor feel alive.

**Independent Test**: With an example pipe open and previews shown, change the filter
word and wait; check that the filter node's and downstream nodes' counts and previews
update without any extra action, and that only one refresh happens for a quick burst of
typing.

**Acceptance Scenarios**:

1. **Given** a valid pipe with previews, **When** the user changes a node setting and
   pauses, **Then** previews refresh automatically within the time stated in the
   success criteria.
2. **Given** the user types several characters quickly, **When** they pause, **Then**
   only one refresh is made for the whole burst, and only the result of the latest
   change is shown.
3. **Given** the pipe is currently invalid, **When** the user edits, **Then** no
   refresh is attempted, the earlier previews are dimmed as out of date, and the
   problems are listed so the user knows why.
4. **Given** the user prefers manual control, **When** they turn live preview off,
   **Then** previews only refresh when the user presses Run.

---

### User Story 4 - Understand and fix a broken node (Priority: P2)

When a source is unreachable or a node fails, the failing node is clearly marked as
"cursed" with a plain-language message, nodes downstream are marked as having no
input, and the user is offered a one-click action that takes them to the fix.

**Why this priority**: The "cracked tombstone with Exorcise" scene is in the demo
script and the constitution requires clear error messages with a recovery action. It
builds on Stories 1–3.

**Independent Test**: Change an example's source address to one that returns "not
found", let it run, and check that the source node shows the error message, merged
results from the healthy source still appear, and the fix action opens the side panel
on the field to correct.

**Acceptance Scenarios**:

1. **Given** a run where one source fails, **When** results arrive, **Then** that node
   shows an error card with the message from the run (for example, "Source 'Hacker
   News' returned 404 Not Found"), and nodes that got no input from it are marked
   accordingly.
2. **Given** an error card, **When** the user activates its fix action ("Exorcise"),
   **Then** the side panel opens on that node with the field most likely at fault in
   focus, and any hint returned by the run is shown next to it.
3. **Given** a pipe rejected before running (for example, it has a loop or no output
   node), **When** the result arrives, **Then** each named node is marked on the canvas
   and the problems are listed; selecting a problem selects its node.
4. **Given** the service cannot be reached or is refusing requests because of too many
   runs, **When** a run is attempted, **Then** the user sees a friendly message saying
   what happened and when to try again, and their work on the canvas is untouched.

---

### User Story 5 - Keep working without losing changes (Priority: P2)

The user's current pipe survives a page reload in the same browser, and they can start
a new empty pipe, reload an example, or export and import the pipe as a file.

**Why this priority**: Losing a half-built pipe on reload is the most frustrating
failure for a demo or a judge. Server-side saving and sharing belong to the later
publish feature, so local keeping is the minimum.

**Independent Test**: Edit a pipe, reload the page, and check that the same nodes,
connections, settings, and positions come back. Export it, start a new pipe, import the
file, and check it is identical.

**Acceptance Scenarios**:

1. **Given** an edited pipe, **When** the user reloads the page, **Then** the same pipe
   is restored, including node positions.
2. **Given** an edited pipe, **When** the user opens an example or starts a new pipe,
   **Then** they are warned that the current pipe will be replaced and can cancel.
3. **Given** a pipe, **When** the user exports it, **Then** they get a file containing
   the pipe document in the shared format; **When** they import such a file, **Then**
   it appears on the canvas, and a file that is not a valid pipe is rejected with a
   message saying why.

---

### User Story 6 - Use the canvas with a keyboard (Priority: P3)

A user who does not use a mouse can add nodes, move between nodes, connect them, edit
settings, run, and read previews using only the keyboard, and screen-reader users
hear node names, statuses, and counts.

**Why this priority**: Required by the constitution ("keyboard navigation on the node
canvas"), but the visual flow can be demonstrated without it.

**Independent Test**: Using only the keyboard, build source → limit → output, run it,
and read the output count, with focus visible at every step.

**Acceptance Scenarios**:

1. **Given** the palette has focus, **When** the user activates a node type, **Then**
   the node is added to the canvas and receives focus.
2. **Given** a focused node, **When** the user uses the connect command and chooses a
   target node from a list, **Then** a connection is created under the same rules as
   dragging.
3. **Given** any status change (running, done, error), **When** it happens, **Then**
   it is announced to assistive technology in plain words.

---

### Edge Cases

- An empty pipe (one with no source node; a new pipe holds only its output node): Run
  is disabled and a short prompt on the canvas explains how to start (drag a source, or
  open an example).
- A node not connected to the output: it is shown as "not part of the run" and gets no
  preview, matching the engine, which validates but does not run it.
- A merge with fewer than two inputs, or an output with no input: shown as invalid
  before any run, with the message telling the user what to connect.
- A run is still in progress when the user makes another change: the older result is
  discarded when it arrives; only the result of the latest pipe is shown.
- A run takes a long time: the running indicator stays visible and the user can keep
  editing; there is no frozen screen.
- A preview item has very long text or many extra fields: preview text is shortened
  with a way to see the full item, and the node card keeps a fixed size.
- Preview content comes from third-party sources and is untrusted: it is always shown
  as plain text and never as live markup, and links in it are not followed
  automatically.
- A pipe that is too large for the service to accept: the user is told the pipe is too
  big instead of getting a vague failure.
- Imported or restored data from an older or broken local copy: it is checked against
  the shared format; if it is not valid, the user is told and offered the examples
  instead of a broken canvas.
- Node names must stay unique: adding a second node of the same type gets a new name
  automatically, and renaming a node to a name already in use is refused.
- Small screens (phone width): the canvas is view-only with the ability to pan, zoom,
  and run, and the palette and editing are hidden, matching the product's non-goals.
- The user has asked their system to reduce motion: all animated effects are replaced
  by static equivalents that carry the same meaning.

## Requirements *(mandatory)*

### Functional Requirements

**Canvas & loading**

- **FR-001**: The editor MUST show a pipe as a graph of nodes and connections on a
  canvas that the user can pan and zoom, with a control to fit the whole pipe into view.
- **FR-002**: On first visit, the editor MUST list the three example pipes and show one
  of them on the canvas without any user action.
- **FR-003**: The user MUST be able to open any example pipe, or start a new empty pipe,
  at any time.
- **FR-004**: When a pipe has no saved node positions, the editor MUST arrange its nodes
  automatically so that data flows in one direction and no nodes overlap.

**Building & editing**

- **FR-005**: The editor MUST provide a palette listing every node type the engine
  supports (each source format, each operator, and output), grouped by kind, each with a
  short description.
- **FR-006**: The user MUST be able to add a node by dragging it from the palette onto
  the canvas, or by activating it in the palette with the keyboard.
- **FR-007**: New nodes MUST get default settings and a unique, readable name; the user
  MUST be able to change the node's display label.
- **FR-008**: The user MUST be able to connect one node's output to another node's
  input. The editor MUST refuse connections that would create a loop, connect a node to
  itself, add a second input to a node that accepts only one, or start from the output
  node, and MUST say why.
- **FR-009**: For merge nodes, the user MUST be able to see and change the order of the
  inputs, because the order determines the order of merged items.
- **FR-010**: Selecting a node MUST open a side panel showing all of that node type's
  settings as labelled form fields with help text, using the same rules as the shared
  pipe format (required fields, allowed values, number ranges).
- **FR-011**: Invalid setting values MUST be reported next to the field as the user
  edits, and the node MUST be marked invalid on the canvas until fixed.
- **FR-012**: The user MUST be able to move, delete, and duplicate nodes, delete
  connections, and undo and redo their last changes (at least the last 50).
- **FR-013**: Everything the editor produces MUST be a pipe document in the shared pipe
  format, so the same pipe can be run, validated, exported, or later published without
  conversion.

**Running & previews**

- **FR-014**: The user MUST be able to run the current pipe with a Run control. Run MUST
  be disabled while the pipe is empty, meaning it has no source node.
- **FR-015**: While live preview is on (the default), the editor MUST run the pipe
  automatically after the user stops making changes for a short pause, as long as the
  pipe passes local checks. A burst of changes MUST lead to a single run.
- **FR-016**: The user MUST be able to turn live preview off, after which runs happen
  only when they press Run.
- **FR-017**: When a run result arrives, each node MUST show its status (success, error,
  skipped, or not part of the run), its item count, and whether its list was cut short;
  the selected node's side panel MUST show its preview of up to 5 items.
- **FR-018**: The final output list MUST be visible in a results area, with each item's
  title, link, date, and summary, and the total count.
- **FR-019**: Only the result for the most recent version of the pipe MUST be shown.
  Results for older versions that arrive later MUST be ignored.
- **FR-020**: After any change, existing previews MUST be visibly marked as out of date
  until a newer result arrives.
- **FR-021**: Preview and output content MUST be shown as plain text. Links MUST open
  only when the user clicks them, in a new tab, and only for web addresses.

**Errors & recovery**

- **FR-022**: A node that failed in a run MUST show an error card with the run's
  human-readable message and any hint, plus a fix action that opens the side panel on
  that node with the most relevant field focused.
- **FR-023**: Nodes reported as having no input because of an upstream failure MUST be
  marked as such and MUST name the node that caused it.
- **FR-024**: When a pipe is rejected before running, every problem MUST be listed in
  plain language, the nodes it names MUST be marked on the canvas, and choosing a
  problem MUST select its node.
- **FR-025**: When the service is unreachable, slow beyond its limit, refuses a pipe as
  too large, or refuses a run because too many were made, the editor MUST show a
  friendly message saying what happened and what to do next, MUST keep the canvas
  unchanged, and MUST NOT retry in a tight loop.

**Keeping work**

- **FR-026**: The editor MUST keep the current pipe, including node positions, in the
  user's browser so that it is restored after a reload.
- **FR-027**: Replacing a pipe that has changes (by opening an example, starting new,
  or importing) MUST ask for confirmation first.
- **FR-028**: The user MUST be able to export the current pipe as a file and import a
  pipe file. Imported and restored pipes MUST be checked against the shared format,
  and invalid ones rejected with a reason.

**Haunted design system**

- **FR-029**: The editor MUST use the project's haunted design language, and every
  spooky effect MUST carry one fixed meaning:
  - green glow on connections and nodes: data flowed / node ran successfully;
  - drifting fog over the canvas: a run is in progress;
  - cracked tombstone card with an "Exorcise" button: an error with a fix action;
  - flickering candle on the Run control: changes not yet previewed.
  The same effect MUST NOT be used to mean anything else.
- **FR-030**: No meaning may be carried by color or motion alone: every status MUST
  also be shown by a text label or icon.
- **FR-031**: All text MUST meet WCAG AA contrast (at least 4.5:1 for normal text), all
  motion MUST last 600 ms or less, and when the user's system asks for reduced motion,
  all animation MUST be replaced by static equivalents.
- **FR-032**: The design MUST use only fonts and assets with permissive licenses, and
  MUST NOT use third-party trademarks or the original tool's branding.

**Accessibility**

- **FR-033**: All editing actions (add, select, move between nodes, connect, delete,
  edit settings, run, open previews) MUST be possible using only the keyboard, with a
  visible focus indicator.
- **FR-034**: Nodes MUST expose their name, type, status, and item count to assistive
  technology, and run status changes MUST be announced.

**Layout**

- **FR-035**: On screens narrower than a tablet, the editor MUST offer a view-only mode
  (view, pan, zoom, run, read results) and hide editing controls.

### Key Entities *(include if feature involves data)*

- **Pipe Document**: The pipe being edited, in the shared pipe format defined by the
  engine feature (nodes, settings, connections, name, description). It is the single
  source of truth for what runs.
- **Canvas Layout**: The on-screen position of each node. It is kept with the pipe so
  that reloading or importing restores the same picture, but it does not change what
  the pipe does.
- **Node Type Catalog**: The list of node types the palette offers, each with its kind
  (source, operator, output), description, allowed number of inputs, settings, and
  default values. Derived from the shared pipe format.
- **Run Result (as shown)**: The latest run outcome attached to the pipe version that
  produced it: per-node status, count, preview, error message and hint, plus the final
  output list. Marked out of date once the pipe changes.
- **Local Draft**: The copy of the current pipe and layout kept in the user's browser,
  with the time it was last changed.
- **Editor Problem**: A problem found either by the editor's local checks or by the
  service's validation, pointing at one or more nodes or connections, shown in plain
  language.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time visitor sees an example pipe run with per-node previews
  within 3 clicks and 15 seconds of opening the product (with sources responding
  normally).
- **SC-002**: A user who has never seen the product can build a 4-node pipe (source,
  filter, limit, output) from an empty canvas and run it successfully in under 2
  minutes.
- **SC-003**: When sources respond normally, refreshed previews appear within 3 seconds
  after the user stops editing, or within 5 seconds if a run already started in the 3
  seconds before the pause. A burst of edits results in exactly one run.
- **SC-004**: In 100% of tested runs with one broken source, the broken node shows the
  error message and a working fix action, and the healthy part of the output is still
  shown.
- **SC-005**: In 100% of tested cases, the result shown on the canvas belongs to the
  latest version of the pipe, even when older runs finish later.
- **SC-006**: A pipe edited and then reloaded in the same browser comes back with 100%
  of its nodes, connections, settings, and positions intact.
- **SC-007**: Every pipe the editor produces is accepted by the shared pipe format check
  whenever the editor shows it as valid (zero cases where the editor says "valid" and
  the service rejects it for format reasons).
- **SC-008**: An automated accessibility check of the editor reports zero contrast or
  keyboard-access violations, and the full build-and-run flow can be completed with the
  keyboard alone.
- **SC-009**: The whole "open example → edit a node → see preview update → break a
  source → fix it" sequence can be shown on camera in under 60 seconds.

## Assumptions

- This feature delivers the visual editor only. Generating pipes from plain English
  ("séance"), saving pipes on the server, publishing, sharing pages, and scheduled runs
  are separate features. The materialize animation for AI-created nodes belongs to the
  séance feature, but the design tokens it uses are defined here.
- The editor relies on the engine feature's existing capabilities: listing and opening
  example pipes, validating a pipe, and running a pipe (inline or by example) with
  per-node results, 5-item previews, hints, and upstream-error information. No new
  engine behavior is required.
- Running is limited by the service (currently about 20 runs per minute per visitor).
  The live-preview pause is chosen so that normal editing stays well below this limit,
  and hitting it is handled by FR-025.
- Work is kept only in the visitor's own browser. There are no accounts (constitution
  principle V), so there is no cross-device sync in this feature.
- Node positions are kept with the pipe in a way the shared format allows (for
  example, as display-only data that the engine ignores). If the shared format has no
  place for them, positions are kept alongside the draft and exported with it.
- Desktop and laptop browsers (current versions of the major browsers) are the target
  for editing; phones get the view-only mode described in FR-035.
- The live-preview pause defaults to about 0.8 seconds and the undo history to at least
  50 steps. These may be tuned during planning without changing this spec's intent.
- "Most relevant field" for the fix action is decided per error type (for example, the
  address field for a source that could not be fetched, the pattern field for a bad
  pattern); when unknown, the first field of the node is focused.
