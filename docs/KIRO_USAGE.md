# How Kiro was used to build Phantom Pipes

> Submission write-up draft. Fill each section with concrete examples and screenshots.
> The `kiro-usage-log` hook appends to the Build log automatically.

## Kiro apps used
- Kiro IDE: …
- Kiro CLI: … (how it differed from the IDE)

## Spec-driven development
- How specs were structured (spec-kit commands → `.kiro/specs/` mirror, EARS requirements,
  Correctness Properties in design.md).
- How it compared to vibe coding: …

## Steering docs
- `product.md`, `tech.md`, `structure.md`, `spec-workflow.md`, `design-system.md`
  (fileMatch on frontend files).
- Strategy that made the biggest difference: …

## Agent hooks
| Hook | Trigger | What it automated | Impact |
|---|---|---|---|
| mirror-spec-to-kiro | specs/*/{spec,plan,tasks}.md edited | keeps Kiro specs in sync | … |
| engine-property-tests | engine operator edited | adds/runs Hypothesis tests | … |
| a11y-theme-check | .tsx edited | design-system + a11y review | … |
| kiro-usage-log | Kiro tasks.md edited | builds this write-up | … |

## MCP
- Servers used and what they enabled: …

## Property-based testing
- Properties enabled and a bug PBT caught that unit tests missed: …

## Kiro powers / custom agents
- …

## Build log
<!-- appended by the kiro-usage-log hook -->

### 2026-11-16: feature 001-pipe-engine (built with Claude Code, not Kiro)

Be accurate in the final write-up: this feature was built in Claude Code using the
Spec Kit skills. The Kiro mirror in `.kiro/specs/pipe-engine/` was created (task T000)
but has not yet been executed by Kiro.

- **Spec Kit flow.** `/speckit-specify`, then `-plan`, `-tasks`, `-analyze`, and
  `-implement`. `/speckit-analyze` found 12 issues before any code was written. Two
  would have failed tests mid-implementation: a filter property that contradicted its own
  "missing field is never kept" rule, and relative date bounds that made an example
  pipe's test depend on the real clock.
- **Property tests caught a real bug.** Hypothesis generated a `copy` map operation and
  the run failed with `'function' object has no attribute 'from_'`. The schema
  generator renames the `copy` property to `copy_`, because `BaseModel.copy` exists. Example-
  based tests had not used that operation.
- **A measurement overruled a plan number.** The plan promised under 50 ms per operator
  for 2,000 items. The RE2 regex filter takes about 55 ms, because RE2 costs about 28 µs
  per search. Kept RE2 for ReDoS safety and raised the budget to 250 ms.
- **Hook worth keeping.** `engine-property-tests` matches this workflow: every operator
  has a property file, and `test_all_ops_props.py` fails if an operator is added without
  a config strategy.
- **Security review, then live verification.** A `security-reviewer` pass
  found DNS rebinding. The fix (pin the connection to the vetted IP) passed its unit tests,
  but only a live HTTPS fetch could show whether TLS still worked. It did (an expired certificate is still rejected), and an A/B run against
  a stable host showed no overhead. The review also showed that the same tools can mislead:
  ruff's autofix removed `as exc` from an `except` block whose closure used it, which
  would have raised `NameError` later (Python unbinds that name when the block ends).
