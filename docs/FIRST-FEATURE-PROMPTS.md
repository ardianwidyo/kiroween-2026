# Ready-to-paste prompts (run inside Kiro, one at a time)

The constitution is already filled in (`.specify/memory/constitution.md`), so start at
`/speckit.specify`. Review each output before running the next command.

## Feature 1 — pipe-engine

```text
/speckit.specify Build the Phantom Pipes pipeline engine. A pipe is a JSON document describing a directed acyclic graph of nodes. Source nodes fetch items from RSS/Atom feeds, JSON URLs, or CSV URLs and normalize them to items with title, link, published date, summary, and arbitrary extra fields. Operator nodes transform item lists: filter (field contains / regex / date range), sort (by field, asc/desc), dedupe (by field), limit (top N), rename/map fields, and merge (union of multiple inputs). An output node returns the final item list. Running a pipe returns the output plus a per-node preview of the first 5 items and any per-node error, so a broken source does not crash the whole pipe. Ship 3 example pipes as seed data.
```

```text
/speckit.clarify
```

```text
/speckit.plan Backend in Python 3.12 with FastAPI and Pydantic v2, managed by uv, under apps/api. Operators are pure functions in apps/api/engine with no I/O; sources live in apps/api/sources and are injected. The pipe JSON schema lives in packages/pipe-schema/pipe.schema.json and is the shared contract. Use pytest plus Hypothesis property-based tests for every operator invariant. Expose POST /pipes/run and GET /pipes/examples.
```

```text
/speckit.tasks
```

```text
/speckit.analyze
```

Then ask Kiro: *"Mirror specs/001-pipe-engine into .kiro/specs/pipe-engine following
.kiro/steering/spec-workflow.md"* (the mirror hook will also keep it in sync), and run
`/speckit.implement` or execute the tasks from the Kiro spec.

## Feature 2 — haunted-canvas (outline)
React Flow editor in apps/web; drag nodes from a palette, connect them, edit params in a
side panel, live preview per node via POST /pipes/run, haunted design system.

## Feature 3 — seance-medium (outline)
Prompt box → LLM → pipe JSON validated against the schema (retry once with validation
errors) → nodes materialize on the canvas. Provider interface with Amazon Bedrock default.

## Feature 4 — tombstone-publish (outline)
Save pipe, publish at /p/{id}.json and /p/{id}.rss, read-only share page with run button.
<!--  -->