# Kiro specs

Each folder here mirrors a spec-kit feature in `/specs/NNN-name/`
(see `.kiro/steering/spec-workflow.md`):

```
.kiro/specs/<feature-name>/
├── requirements.md   # EARS acceptance criteria
├── design.md         # architecture + Correctness Properties (for PBT)
└── tasks.md          # executable task list for Kiro
```

Planned features (build in this order; stop adding once the demo story is complete):

1. `pipe-engine` — pipeline JSON schema + pure operators + RSS/JSON/CSV sources + PBT.
2. `haunted-canvas` — React Flow editor, live per-node preview, haunted design system.
3. `seance-medium` — natural language → validated pipeline JSON (LLM provider interface).
4. `tombstone-publish` — publish a pipe as JSON/RSS endpoint + read-only share page.
5. `haunting-schedule` (stretch) — scheduled runs + new-item notification.
