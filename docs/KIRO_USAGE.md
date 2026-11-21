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

### 2026-11-17: feature 002-haunted-canvas (built with Spec Kit skills + Kiro mirror)

- **Spec mirror & steering (`fileMatch: apps/web/**`).** Synchronized `specs/002-haunted-canvas/{spec,plan,tasks}.md` to `.kiro/specs/haunted-canvas/{requirements,design,tasks}.md` (T000) before writing any frontend code, and enforced `design-system.md` tokens (`tokens.ts`, no hard-coded hex/rgb in `src/components/**`) and `jsx-a11y` + `no-restricted-syntax` on `dangerouslySetInnerHTML`.
- **Client/server validation parity.** Replicated `apps/api/engine/validate.py` envelope-plus-per-node Ajv 2020 validation and graph/date checks in `apps/web/src/pipe/{schema,checks}.ts` so the client catches every pre-run error with the exact same error codes (`cycle`, `unknown_node_type`, `invalid_date_bound`, etc.), leaving only RE2 lookaround syntax (`invalid_regex`) to the server.
- **Property-based & fake-timer tests caught state/timing bugs early.**
  - In `store.test.ts` / `ops.prop.test.ts`, testing undo/redo alongside selection revealed that `zundo` recorded a snapshot on `select()` unless `equality` compared `{pipe, layout}` by reference.
  - In `scheduler.test.ts`, testing 429 cooldown expiry showed that calling `scheduleRun(0)` queued an extra `setTimeout` instead of firing immediately when spacing had already elapsed; fixed by invoking `executeScheduledRun()` directly on cooldown timer completion.

### 2026-11-18: feature 003-seance-medium (Spec Kit skills + Kiro mirror)

- **`/speckit-analyze` found a hole before any code existed.** The clarified rule "an example request still works when the AI is down" only covered *not configured* and *cap reached* in the plan. A Bedrock failure during the demo would have shown an error, which is exactly the on-camera failure the clarification was meant to prevent. The fix (fall back to the saved answer on a provider timeout or error, and report `unreachable` for 5 minutes) went into the spec before implementation.
- **Reading the real schema corrected the plan.** The plan said the schema's free-form map was `headers`; it is `extraPaths`. It also planned an `anyOf` answer envelope, but constrained decoding is safer with a flat object, so the envelope became `{kind, pipe, leftOut, reason}`. Both are fixed in the code and recorded here, not in the original plan text.
- **Adding the Bedrock SDK changed an unrelated dependency.** `anthropic[bedrock]` pulls `botocore`, which pins `python-dateutil<3`, so the lock file moved dateutil from 4.0.0 to 2.9.0. The 214 existing engine tests were re-run and still pass.
- **A property test was wrong, not the code.** The first version of the "latest-wins" property asserted that the canvas never changes while a summon waits for confirmation, but the user can still edit. fast-check's counterexample showed it; the property now exempts the user's own edits.
- **A timing flake, understood rather than retried.** The materialize class only lives for 400 ms, so polling for it failed. A `MutationObserver` sampling on the next frame records it deterministically, and the reduced-motion case runs in its own context because a second tab in the same context never got animation frames.
- **A command that should not have run.** While checking whether Prettier warnings predated my changes I ran `git stash` and `git stash pop` in one command. Nothing was lost (untracked files are not stashed, and the stash list was empty afterwards), but it is not a safe way to ask that question; `git status` and the file's line endings answered it.
- **Convergence found five gaps, and the new tests found a sixth problem.** `/speckit-converge` listed stale medium status after an outage, an unmeasured "3 actions" criterion, live checks never run, thin palette assertions and a fog indicator. Fixing the last one with a lighter fog layer failed axe (contrast 4.18, needs 4.5); a darker layer passed. Running the whole suite then showed summoned pipes occasionally stayed invisible (about 2 in 16 fresh-browser runs). React Flow forgets a node's measured size whenever the canvas rebuilds its node objects, and the canvas ignored the `dimensions` changes that would have told it the sizes. It now remembers them and passes them back (`PipeCanvas.tsx`); 48 of 48 repeat runs and the full suite pass. The existing example flow had never shown it because loading an example mounts fresh nodes instead of replacing a pipe in place.

### 2026-11-19: feature 004-tombstone-publish (Spec Kit skills + Kiro mirror)

- **`/speckit-analyze` again found the problem before the code.** The first plan let a wrong key, a missing key and an unknown id answer differently (401, 401, 404), which lets anyone probe for ids. The remediation made all three the same `401 invalid_manage_key`, compares the key against a dummy digest for an unknown id, and made every "gone" case (never existed, malformed, unpublished, expired) one identical 404 on every endpoint. Tests assert identical bytes, not just identical status codes.
- **The engine had no "needs a source" rule.** The plan assumed `validate_pipe` refused a pipe with no source node. It does not, and an output-only pipe gets a confusing `arity` issue, so the service checks for a source first and answers `no_source`.
- **A test caught a real layout bug.** The share page's graph had height 0 (a percentage height inside a flex item), so nodes showed but panning and zooming did nothing. Unit tests could not see it; the Playwright test that drags and zooms did. The fix reuses the editor's wrapper.
- **A secrets test needed to know whose log it was reading.** The first version failed because the SQL driver logs statement parameters at DEBUG, including the pipe text. The app does not do that, so the test now reads the application's own loggers, and the production log level excludes the driver's DEBUG lines.
- **Two things that looked like bugs were the design.** A drag on a node of a view-only canvas pans the graph instead of moving the node, so the test compares two nodes' positions; and `Ctrl+Z` after confirming "Open the copy" restores the earlier pipe because the copy keeps the undo history, exactly like a summon.
- **Flaky neighbours.** Under a full parallel run three older timing-based property tests (runner and scheduler latest-wins) can miss their time budget; they pass alone and are unchanged by this feature, so they were not touched.
