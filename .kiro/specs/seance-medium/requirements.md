# Requirements: Séance Medium

Mirrors `specs/003-seance-medium/spec.md`. Format: EARS ("WHEN … THE SYSTEM SHALL …").
"THE SYSTEM" is the editor in `apps/web` plus the new medium service in `apps/api`. The
pipe format, the engine's pre-run checks, and the editor's loading, layout, preview, undo
and draft features are used unchanged.

## US1 — Summon a pipe from a plain-English request (P1, MVP)

- **R1.1 (FR-001)** THE SYSTEM SHALL show a séance prompt box with a Summon control and a keyboard shortcut to summon.
- **R1.2 (FR-002)** WHILE the request is empty or only spaces, or a summon is in progress, THE SYSTEM SHALL disable Summon.
- **R1.3 (FR-003)** THE SYSTEM SHALL limit the request to 1,000 characters and, WHEN the request reaches 800 characters, SHALL show how many characters remain.
- **R1.4 (FR-005)** WHILE summoning, THE SYSTEM SHALL show a summoning indicator, keep the current canvas visible, and offer Cancel.
- **R1.5 (FR-006, FR-007)** WHEN a request is summoned, THE SYSTEM SHALL produce a pipe in the shared format, using only node types and settings that the shared schema defines, and SHALL give the AI provider a description of those types and rules generated from that schema.
- **R1.6 (FR-013)** WHEN the request contains feed or data addresses, THE SYSTEM SHALL use them unchanged in the pipe's source nodes.
- **R1.7 (FR-013, FR-013a)** WHEN the request names a topic but no addresses, THE SYSTEM SHALL take source addresses only from the vetted feed catalog and mark each such source "chosen by the medium from the catalog"; IF no catalog feed fits, THE SYSTEM SHALL decline and ask for a feed address.
- **R1.8 (FR-014)** WHEN a pipe is summoned, THE SYSTEM SHALL show its short name and one-sentence description.
- **R1.9 (FR-015)** WHEN a summoned pipe arrives, THE SYSTEM SHALL load it through the editor's normal pipe loading, so it is editable, kept in the draft, exportable and previewed like any pipe.
- **R1.10 (FR-016, FR-030)** WHEN a summoned pipe appears, THE SYSTEM SHALL show its nodes with the materializing effect (without animation when reduced motion is preferred) and SHALL announce "Summoned '<name>' with N nodes."
- **R1.11 (FR-017)** WHEN a summoned pipe appears, THE SYSTEM SHALL run it once so every node shows a preview.
- **R1.12 (FR-028)** THE SYSTEM SHALL show every medium-produced text as plain text, never as markup.
- **R1.13 (FR-014a)** WHEN a summon is made, THE SYSTEM SHALL build the pipe from the request alone and SHALL NOT send the current canvas pipe to the AI provider.
- **R1.14 (SC-001)** WHEN the demo request is summoned, THE SYSTEM SHALL show the pipe with previews within 20 s in 9 of 10 tries.

## US2 — The medium corrects itself before giving up (P1)

- **R2.1 (FR-008)** WHEN an answer arrives, THE SYSTEM SHALL check it against the shared pipe schema and the engine's pre-run rules, and SHALL treat an answer that cannot be read as a pipe as failing the checks.
- **R2.2 (FR-009)** WHEN the first answer fails the checks, THE SYSTEM SHALL make exactly one more attempt, giving the provider the request, the rejected answer and the list of problems.
- **R2.3 (FR-010)** WHEN the second answer also fails, THE SYSTEM SHALL stop, show a friendly failure, and leave the canvas and the request unchanged.
- **R2.4 (FR-010, SC-003)** THE SYSTEM SHALL make at most two requests to the AI provider per summon.
- **R2.5 (FR-011, SC-003)** THE SYSTEM SHALL show or run only a pipe that has passed every check.
- **R2.6 (FR-012)** WHEN the request is not something a pipe can do, THE SYSTEM SHALL decline with a short plain-language reason, and SHALL NOT retry.
- **R2.7 (FR-013)** IF a source address is in neither the request nor the catalog, THEN THE SYSTEM SHALL fail the checks for that answer.
- **R2.8 (FR-014)** IF the pipe's name or description is empty, THEN THE SYSTEM SHALL fail the checks for that answer.

## US3 — Keep or discard what was summoned (P2)

- **R3.1 (FR-018)** WHEN the canvas holds changes the user made, THE SYSTEM SHALL ask for confirmation before showing the summoned pipe, and SHALL keep the current pipe if the user declines.
- **R3.2 (FR-019)** WHEN a summoned pipe is shown, THE SYSTEM SHALL make it a single undoable step, so one undo restores the previous pipe exactly and redo re-applies the summon.
- **R3.3 (FR-005)** WHEN a summon is cancelled or superseded, THE SYSTEM SHALL ignore any later answer for it.

## US4 — Get started without knowing what to type (P2)

- **R4.1 (FR-004)** THE SYSTEM SHALL offer at least three example requests.
- **R4.2 (FR-004)** WHEN the user chooses an example request, THE SYSTEM SHALL fill the prompt box and SHALL NOT summon until the user presses Summon.
- **R4.3 (SC-005)** THE SYSTEM SHALL let a first-time visitor see a summoned pipe with previews in 3 actions or fewer.

## US5 — Friendly behaviour when the medium is unavailable (P2)

- **R5.1 (FR-023)** WHEN a summon exceeds 30 seconds, THE SYSTEM SHALL end it, tell the user, offer "Try again", and show no partial pipe.
- **R5.2 (FR-024)** WHEN the per-visitor limit is reached, THE SYSTEM SHALL tell the user roughly when to try again and SHALL NOT contact the AI provider.
- **R5.3 (FR-022, FR-022a)** WHEN no provider is usable (not configured, daily cap reached, or a provider call failed in the last 5 minutes), THE SYSTEM SHALL summon an unchanged example request from its saved answer, labelled "saved answer", without contacting the provider and without counting toward the daily cap.
- **R5.4 (FR-022a)** WHEN a live provider call for an unchanged example request times out or fails, THE SYSTEM SHALL return that example's saved answer.
- **R5.5 (FR-022)** WHEN no provider is usable and the user types their own request, THE SYSTEM SHALL show Summon as unavailable with a short reason pointing to the examples, and every other editor feature SHALL keep working.
- **R5.6 (FR-025)** WHEN a failure occurs (timeout, provider error, limit, unreachable service, checks failed twice, declined request), THE SYSTEM SHALL show a plain-language message with a recovery action, without exposing internal details, credentials or the AI's raw answer.

## Cross-cutting — Provider, safety and accessibility

- **R6.1 (FR-020)** THE SYSTEM SHALL talk to the AI through a swappable provider, chosen by configuration, with Amazon Bedrock as the default.
- **R6.2 (FR-021)** THE SYSTEM SHALL include a scripted provider for tests, so check-and-retry behaviour can be tested without a real AI service.
- **R6.3 (FR-026)** THE SYSTEM SHALL keep provider credentials on the service side and SHALL NOT send them to the browser.
- **R6.4 (FR-027)** WHEN a summon finishes, THE SYSTEM SHALL record its outcome, attempts and duration, and SHALL NOT store the request text.
- **R6.5 (FR-029)** THE SYSTEM SHALL follow the haunted design language: WCAG AA contrast, keyboard operation, visible focus, and no meaning carried by color or motion alone.
- **R6.6 (SC-007)** WHEN an automated accessibility check runs on the séance box and its messages, THE SYSTEM SHALL have zero contrast or labelling violations.
- **R6.7 (SC-002, SC-004)** WHEN at least 10 reference requests are summoned, THE SYSTEM SHALL produce a checked pipe within two attempts for at least 90% of them, and every address written in a request SHALL appear unchanged.
- **R6.8 (SC-006)** IN every tested failure case, THE SYSTEM SHALL show a message with a recovery action and leave the canvas unchanged.
- **R6.9 (SC-008)** THE SYSTEM SHALL let the demo flow "type request → summon → see previews → edit a node → see preview update" run on camera in under 60 seconds.
