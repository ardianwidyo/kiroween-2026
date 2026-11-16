# Requirements: Pipe Engine

Mirrors `specs/001-pipe-engine/spec.md`. Format: EARS ("WHEN … THE SYSTEM SHALL …").

## US1 — Run a pipe and get combined results

- **R1.1 (FR-005, FR-006)** WHEN a pipe contains an RSS, Atom, JSON, or CSV source, THE SYSTEM SHALL normalize every record into an item with title, link, published date, summary, and extra fields.
- **R1.2 (FR-007)** WHEN a JSON or CSV source gives no field mapping, THE SYSTEM SHALL map same-named keys or columns (and the documented aliases) to the standard fields.
- **R1.3 (FR-008)** WHEN a date cannot be parsed, THE SYSTEM SHALL leave `published` empty and SHALL NOT fail the node.
- **R1.4 (FR-009)** WHEN a source returns more than 500 items, THE SYSTEM SHALL keep the first 500 and flag the node report as truncated.
- **R1.5 (FR-011)** WHEN a filter node runs, THE SYSTEM SHALL keep only items matching its contains / regex / date-range rule, optionally negated, and SHALL NOT add or alter items.
- **R1.6 (FR-012)** WHEN a sort node runs, THE SYSTEM SHALL order items stably by the chosen field, comparing dates as dates and numbers as numbers, with items missing the field last.
- **R1.7 (FR-013)** WHEN a dedupe node runs, THE SYSTEM SHALL keep the first item for each distinct (trimmed, case-folded) value and keep every item missing the field.
- **R1.8 (FR-014)** WHEN a limit node runs with N, THE SYSTEM SHALL return the first N items.
- **R1.9 (FR-015)** WHEN a map node runs, THE SYSTEM SHALL apply its rename/copy/set/remove operations in order without changing item count or order.
- **R1.10 (FR-016)** WHEN a merge node runs, THE SYSTEM SHALL concatenate its inputs in edge order.
- **R1.11 (FR-017)** THE SYSTEM SHALL produce identical output for identical input and configuration.

## US2 — Previews and error isolation

- **R2.1 (FR-018)** WHEN a pipe runs, THE SYSTEM SHALL return the output plus, for each node, status, count, a preview of up to 5 items, and any error.
- **R2.2 (FR-019)** WHEN a node fails, THE SYSTEM SHALL report its error, treat its output as an empty list downstream, and still return the final output.
- **R2.3 (FR-020)** WHEN reporting an error, THE SYSTEM SHALL use a plain-English message naming the node and SHALL NOT expose stack traces or server paths.
- **R2.4 (FR-009, FR-021)** WHEN a source exceeds 10 s or the run exceeds 30 s, THE SYSTEM SHALL report a timeout for the affected nodes.
- **R2.5 (FR-022)** WHEN several sources are independent, THE SYSTEM SHOULD fetch them concurrently.
- **R2.6 (FR-010)** WHEN a source URL is not http(s) or resolves to a non-public address, THE SYSTEM SHALL refuse it with a `blocked_url` error.

## US3 — Example pipes

- **R3.1 (FR-023)** WHEN the application starts fresh, THE SYSTEM SHALL offer exactly three example pipes.
- **R3.2 (FR-024)** THE example pipes SHALL together cover all source formats and all operator types, using only public data sources.
- **R3.3 (FR-025)** THE SYSTEM SHALL ensure every example validates and has a themed name and description.

## US4 — Validation

- **R4.1 (FR-001–FR-003)** WHEN a pipe has a cycle, a missing node, a duplicate id, an unknown type, bad settings, the wrong input count, or not exactly one output, THE SYSTEM SHALL reject it before fetching anything, listing every issue with the node involved.
- **R4.2 (FR-004)** THE SYSTEM SHALL publish the pipe format as one shared JSON Schema.
