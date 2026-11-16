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
