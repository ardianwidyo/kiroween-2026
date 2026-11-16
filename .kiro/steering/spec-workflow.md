---
inclusion: always
---

# Spec Workflow: spec-kit ⇄ Kiro specs

This project uses GitHub spec-kit commands (in `.kiro/prompts/`) AND Kiro-native specs.
Follow this bridge so both stay consistent:

1. Run spec-kit commands in order: `/speckit.specify`, `/speckit.clarify`,
   `/speckit.plan`, `/speckit.tasks`, `/speckit.analyze`. Output goes to
   `specs/NNN-feature-name/`.
2. Mirror into `.kiro/specs/feature-name/`:
   - `requirements.md` — user stories + acceptance criteria rewritten in EARS
     format ("WHEN <trigger> THE SYSTEM SHALL <response>"), derived from `spec.md`.
   - `design.md` — architecture, data model, interfaces, error handling, and a
     **Correctness Properties** section listing invariants to be tested with
     property-based tests; derived from `plan.md`, `data-model.md`, `contracts/`.
   - `tasks.md` — checkbox task list derived from `tasks.md`, each task referencing
     requirement IDs.
3. Implement by executing tasks from `.kiro/specs/feature-name/tasks.md` (or
   `/speckit.implement`), ticking both task lists.
4. After implementation, run `/speckit.converge` and append any remaining work.
5. Log anything noteworthy (what Kiro got right/wrong, hooks that saved time, steering
   changes that improved output) in `docs/KIRO_USAGE.md`.

Never edit generated code without updating the spec when behavior changes.
