# Feature Specification: Phantom Pipes Pipeline Engine

**Feature Branch**: `001-pipe-engine`

**Created**: 2026-11-16

**Status**: Draft

**Input**: User description: "Build the Phantom Pipes pipeline engine. A pipe is a JSON document describing a directed acyclic graph of nodes. Source nodes fetch items from RSS/Atom feeds, JSON URLs, or CSV URLs and normalize them to items with title, link, published date, summary, and arbitrary extra fields. Operator nodes transform item lists: filter (field contains / regex / date range), sort (by field, asc/desc), dedupe (by field), limit (top N), rename/map fields, and merge (union of multiple inputs). An output node returns the final item list. Running a pipe returns the output plus a per-node preview of the first 5 items and any per-node error, so a broken source does not crash the whole pipe. Ship 3 example pipes as seed data."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Run a pipe and get combined results (Priority: P1)

A curator (for example, a community moderator) has a pipe that pulls items from one or
more web feeds, keeps only the items they care about, orders them, and trims the list.
They run the pipe and receive one clean, combined list of items in a consistent shape,
whatever the format of the original sources.

**Why this priority**: This is the core value of the product. Every other feature
(canvas editor, AI-generated pipes, publishing) depends on a pipe that runs and returns
correct results.

**Independent Test**: Run a pipe definition with one RSS source → filter → sort →
limit → output against a known feed, and check that the returned list matches the
expected items in the expected order.

**Acceptance Scenarios**:

1. **Given** a valid pipe with an RSS source, a "title contains 'AI'" filter, a
   newest-first sort, and a limit of 10, **When** the user runs it, **Then** the
   output has at most 10 items, every item's title contains "AI" (case-insensitive),
   and items are ordered newest first.
2. **Given** a pipe that merges two sources and dedupes by link, **When** the user runs
   it, **Then** the output contains each distinct link exactly once.
3. **Given** sources in RSS, Atom, JSON, and CSV formats, **When** each is run through
   a pipe, **Then** every output item has the same standard fields (title, link,
   published date, summary) plus any other source fields kept as extra fields.

---

### User Story 2 - See what each step produces, and where it breaks (Priority: P1)

While building or debugging a pipe, the user wants to see a small sample of what each
node produces, and to see clearly which node failed and why, without the whole pipe
failing because one source is down.

**Why this priority**: The demo story's "live preview per node" and "cursed source with
a fix button" both depend on this. Without it the canvas editor cannot show results
or errors.

**Independent Test**: Run a pipe where one of two merged sources points to a URL that
returns an error. Check that the run still returns output from the healthy source, a
preview for every node that ran, and an error message attached to the broken source
node.

**Acceptance Scenarios**:

1. **Given** any pipe that runs successfully, **When** the user runs it, **Then** the
   result includes, for every node, a preview of up to its first 5 items and the total
   item count for that node.
2. **Given** a pipe where one of two merged sources is unreachable, **When** the user
   runs it, **Then** the broken source node shows a human-readable error, the merge
   continues with the healthy source, and the final output is still returned.
3. **Given** a pipe whose only source fails, **When** the user runs it, **Then** the
   output is an empty list, the run still completes, and the failed node and every node
   downstream of it are reported as having no input, with the root cause pointing at
   the source.

---

### User Story 3 - Load ready-made example pipes (Priority: P2)

A first-time visitor (including a hackathon judge) opens the product and immediately
finds three working example pipes they can run without building anything.

**Why this priority**: The constitution requires seed example pipes on first visit, so
judges never face an empty screen. It depends on Stories 1 and 2 working.

**Independent Test**: On a fresh installation, list available pipes, confirm the three
examples are present, run each one, and confirm each returns a non-empty output.

**Acceptance Scenarios**:

1. **Given** a fresh installation with no user data, **When** the pipe list is opened,
   **Then** exactly the three example pipes are available.
2. **Given** each example pipe, **When** it is run, **Then** it completes and returns
   at least one output item (assuming its public sources are online).
3. **Given** the three examples together, **When** they are reviewed, **Then** they
   cover all three source formats (feed, JSON, CSV) and every operator type at least
   once.

---

### User Story 4 - Get clear feedback on an invalid pipe (Priority: P2)

When a pipe document is malformed (for example, it contains a cycle, refers to a node
that does not exist, has no output node, or has an invalid operator setting), the user
is told exactly what is wrong before anything is fetched.

**Why this priority**: AI-generated and hand-edited pipes will often be imperfect.
Clear validation errors let the editor and the AI "medium" fix them instead of failing
silently.

**Independent Test**: Submit a set of deliberately broken pipe documents and check
that each is rejected with a specific message naming the problem and the node involved,
and that no source is fetched.

**Acceptance Scenarios**:

1. **Given** a pipe in which node A feeds B and B feeds A, **When** it is run, **Then**
   it is rejected with an error that names the cycle, and no source is fetched.
2. **Given** a pipe whose filter uses an invalid regular expression, **When** it is
   run, **Then** it is rejected with an error identifying that filter node and the
   problem with the pattern.
3. **Given** a pipe with zero or more than one output node, **When** it is run,
   **Then** it is rejected with an error explaining that exactly one output node is
   required.

---

### Edge Cases

- A source returns zero items: downstream nodes run normally on an empty list, and the
  output is empty without an error.
- A source returns content that cannot be parsed as the declared format (for example,
  HTML instead of RSS): that source node reports a parse error, and the pipe continues
  as for an unreachable source.
- A source is slow: it is abandoned after a fixed timeout and reported as a timeout
  error for that node.
- A source returns a very large number of items: only the first 500 items are kept,
  and the node reports that the list was truncated.
- An item is missing a standard field (no date, no link): the field is left empty, and
  the item is still kept.
- Dates come in many formats or without a time zone: they are normalized to a single
  standard form, and dates that cannot be parsed are left empty rather than causing an
  error.
- Sorting by a field that some items lack: items without the field are placed last,
  whether the order is ascending or descending.
- Sorting items that have equal values: their original relative order is preserved, so
  results are repeatable.
- Dedupe keeps the first occurrence of each value, and items missing the dedupe field
  are all kept.
- Limit of 0 returns an empty list. A limit larger than the input returns the whole
  input. A negative limit is a validation error.
- A filter on a field that does not exist on an item does not match that item.
- A merge with fewer than two inputs is a validation error that tells the user to connect
  another input or remove the merge.
- A JSON source whose items are nested inside the document (for example, under
  `data.items`) uses a configurable path to locate the list of items.
- A node that is not connected to the output is still validated, but it is not run.
- Sources are only fetched over the public internet. Requests to private, local, or
  internal network addresses are refused with a clear error.

## Requirements *(mandatory)*

### Functional Requirements

**Pipe document & validation**

- **FR-001**: A pipe MUST be a single JSON document that lists named nodes, each with a
  type and settings, and the connections between them. The connections MUST form a
  directed acyclic graph.
- **FR-002**: The system MUST validate a pipe before running it and reject it with a
  specific, human-readable message if it has a cycle, a connection to a missing node,
  a duplicate node name, an unknown node type, invalid or missing settings, the wrong
  number of inputs for a node, or not exactly one output node.
- **FR-003**: Validation errors MUST identify the node(s) involved, and a pipe that
  fails validation MUST NOT fetch any source.
- **FR-004**: The pipe document format MUST be published as a single shared schema so
  that the editor, the AI "medium", and the engine all agree on the same shape.

**Sources**

- **FR-005**: The system MUST support source nodes for RSS feeds, Atom feeds, JSON
  documents at a URL, and CSV files at a URL.
- **FR-006**: Every source MUST normalize its records into items with the standard
  fields title, link, published date, and summary. All other fields from the source
  MUST be kept as extra fields on the item.
- **FR-007**: JSON sources MUST allow the user to specify where the list of items is
  in the document, and which source fields map to the standard fields. CSV sources
  MUST allow the user to specify which columns map to the standard fields. Sensible
  defaults MUST apply when no mapping is given (for example, a column named "title"
  maps to title).
- **FR-008**: Published dates MUST be normalized to one standard date-time form in UTC.
  Values that cannot be parsed MUST become empty instead of failing the node.
- **FR-009**: Each source fetch MUST time out after a fixed limit (default 10 seconds)
  and MUST keep at most 500 items, reporting when it truncated the list.
- **FR-010**: Sources MUST refuse URLs that are not `http`/`https` or that point to
  private, loopback, or internal network addresses.

**Operators**

- **FR-011**: The **filter** operator MUST keep items that match one rule on one
  field. The rule is one of: *contains* (case-insensitive text match), *matches regex*,
  or *date between* (inclusive start and/or end, either may be left open). It MUST
  allow the result to be inverted ("does not contain"). It MUST never add items or
  change their contents.
- **FR-012**: The **sort** operator MUST order items by one field, ascending or
  descending, comparing dates as dates, numbers as numbers, and text without regard to
  case. It MUST be stable and MUST place items missing the field last.
- **FR-013**: The **dedupe** operator MUST remove items whose value for a chosen field
  has already been seen, keeping the first occurrence. Text values MUST be compared
  after trimming whitespace and ignoring case. Applying dedupe twice MUST give the same
  result as applying it once.
- **FR-014**: The **limit** operator MUST keep the first N items (N ≥ 0) in their
  current order.
- **FR-015**: The **rename/map** operator MUST rename fields, copy a field to a new
  name, set a field to a fixed value, or remove a field, applied in the listed order,
  without changing the number or order of items.
- **FR-016**: The **merge** operator MUST accept two or more inputs and return all
  their items in the order the inputs are listed (union, no implicit dedupe).
- **FR-017**: All operators MUST be deterministic: the same input items and settings
  MUST always produce the same output.

**Running a pipe**

- **FR-018**: Running a valid pipe MUST return: the final item list from the output
  node, and for each node that ran, its status (success, error, or skipped), its total
  item count, a preview of its first 5 items, and an error message if it failed.
- **FR-019**: A failure in one node (unreachable source, timeout, parse error) MUST NOT
  stop the run. The failed node MUST report its error. Any operator that receives the
  failed node's output MUST treat it as an empty list. The final output MUST still be
  returned.
- **FR-020**: Error messages MUST be written for non-technical users, state which node
  failed and why (for example, "Source 'Tech News' returned 404 Not Found"), and MUST
  NOT expose internal details such as stack traces or server paths.
- **FR-021**: A complete pipe run MUST finish within a bounded total time (default 30
  seconds). Nodes still running at the deadline MUST be reported as timed out.
- **FR-022**: Nodes that do not depend on each other (for example, several sources)
  SHOULD run at the same time, so that the total run time is close to that of the
  slowest source, not the sum of all sources.

**Seed data**

- **FR-023**: The product MUST ship three example pipes that are available on a fresh
  installation without any user action.
- **FR-024**: Together, the examples MUST use each source format (feed, JSON, CSV) and
  each operator type (filter, sort, dedupe, limit, rename/map, merge) at least once, and
  MUST use only public, freely accessible data sources whose terms allow this use.
- **FR-025**: Every example pipe MUST pass validation, and each example MUST have a
  short human-readable name and description that fit the spooky theme.

### Key Entities *(include if feature involves data)*

- **Pipe**: A named, described pipeline definition. It contains a set of nodes and the
  connections between them, plus a schema version for future changes.
- **Node**: One step in a pipe, identified by a unique name within the pipe. It has a
  type (source, operator, or output), type-specific settings, and an optional display
  label.
- **Connection**: A directed link from one node's output to another node's input. Order
  matters for merge inputs.
- **Item**: One normalized record flowing through a pipe. It has standard fields (title,
  link, published date, summary) and any number of extra fields.
- **Run Result**: The outcome of running a pipe. It contains the final output items and
  one Node Report per node, plus the total run time.
- **Node Report**: For one node in one run, the status (success / error / skipped), item
  count, first-5-item preview, error message if any, and flags such as "truncated".
- **Example Pipe**: A pipe shipped as seed data, marked as an example so it can be told
  apart from pipes the user creates.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Each of the 3 example pipes completes a run in under 5 seconds when its
  sources respond normally, so the demo stays well within the 60-second flow.
- **SC-002**: In 100% of runs where one source is broken, the user still receives the
  output from healthy sources and an error message that names the broken node.
- **SC-003**: 100% of the invalid pipe documents in the validation test set are
  rejected before any source is fetched, each with a message that names the offending
  node or connection.
- **SC-004**: Every operator meets its stated invariants across thousands of randomly
  generated inputs. For example, filter never adds items, sort is idempotent,
  dedupe(dedupe(x)) = dedupe(x), and limit(N) returns at most N items.
- **SC-005**: Items from RSS, Atom, JSON, and CSV sources are indistinguishable in shape
  once normalized: all four expose the same standard fields in 100% of the
  normalization test cases.
- **SC-006**: A first-time visitor can run an example pipe and see results within 3
  clicks of opening the product. (This is measured once the canvas editor exists. This
  feature provides the engine and seed data that make it possible.)

## Assumptions

- This feature delivers the engine, the pipe schema, the run capability, and the seed
  data. The visual canvas editor, natural-language generation, publishing, and
  scheduling are separate features that use this engine.
- Pipes are run on demand when the user asks. Caching and scheduled runs are out of
  scope.
- No user accounts: example pipes and any saved pipes are visible to every visitor of
  the demo, which matches the constitution's "no signup" rule.
- Each node has one output. Only merge accepts multiple inputs, and every other
  operator and the output node accept exactly one.
- The 5-item preview size, 500-item source cap, 10-second source timeout, and
  30-second run limit are defaults sized for a live demo. They may be tuned during
  planning without changing this spec's intent.
- Source data is only read, never written back. Fetched content is treated as
  untrusted: it is only parsed as data, and never executed or rendered as markup by
  the engine.
- Sources requiring authentication (API keys, logins, cookies) are out of scope for
  this feature.
- The example pipes depend on public third-party feeds that may change or go offline.
  Example data is chosen from stable, long-lived open sources, and a broken example
  source is handled like any other broken source (FR-019).
