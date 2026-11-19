# Feature Specification: Séance Medium (Plain-English Pipe Summoning)

**Feature Branch**: `003-seance-medium`

**Created**: 2026-11-17

**Status**: Draft

**Input**: User description: "Prompt box → LLM → pipe JSON validated against the schema (retry once with validation errors) → nodes materialize on the canvas. Provider interface with Amazon Bedrock default."

## Clarifications

### Session 2026-11-18

- Q: If the AI service can't be used on the public demo (outage, missing credentials, or daily cost cap reached), what should the prompt box do? → A: Saved answers. The example requests still summon their pre-built, pre-checked pipes, clearly labelled as saved answers; typed requests show "unavailable".
- Q: When a request names a topic but no feed addresses, where should source addresses come from? → A: Only from a vetted catalog of known-good feeds; if nothing in it fits, the medium declines and asks for an address. Addresses the user types are always used unchanged.
- Q: When a pipe is already on the canvas, should the medium be able to change it, or does every summon build a new pipe? → A: Replace only. Every summon builds a new pipe that replaces the canvas (with replace confirmation and undo); changing the current pipe is done by hand and refining with the medium is out of scope.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Summon a pipe from a plain-English request (Priority: P1)

A curator who has never built a pipe types what they want into the séance prompt box,
for example: "Merge tech news from these 3 RSS feeds, keep only items mentioning AI,
remove duplicates, newest first, top 10." They press Summon. After a short "summoning"
state, a complete, connected pipe appears on the canvas: its nodes fade in as ghosts
and settle into place. The pipe then runs on its own, so every node shows its preview,
exactly as if the user had built it by hand.

**Why this priority**: This is step 1 and 2 of the demo story ("Séance prompt" →
"Summoning") and the product's one-line pitch. Without it the product is only a
visual editor.

**Independent Test**: On a fresh browser, type the demo request above (with three real
feed addresses), press Summon, and check that a pipe with sources, a merge, a filter,
a dedupe, a sort, a limit and an output appears on the canvas, passes the editor's
checks, and runs with previews on every node, without any manual edits.

**Acceptance Scenarios**:

1. **Given** the editor is open, **When** the user types a request and presses Summon
   (or the keyboard shortcut), **Then** a summoning indicator appears, the prompt box
   and Summon control are disabled for the duration, and the current canvas stays
   visible.
2. **Given** the medium returns a pipe that passes every check, **When** it arrives,
   **Then** its nodes appear on the canvas laid out left-to-right with a
   "materializing" effect, its name and short description are shown, and a run starts
   automatically so previews appear.
3. **Given** a request that names specific feed or data addresses, **When** the pipe
   is summoned, **Then** those exact addresses are used in the source nodes.
4. **Given** a request that names a topic but no addresses (for example, "space news
   from NASA"), **When** the pipe is summoned, **Then** the sources use addresses from
   the vetted feed catalog only, and each such source is marked as "chosen by the
   medium from the catalog" so the user can see where it came from. If no catalog feed
   fits the topic, the medium declines and asks the user to name a feed address.
5. **Given** the user prefers reduced motion, **When** a pipe is summoned, **Then** the
   nodes appear without animation, and a text announcement states that the pipe was
   summoned and how many nodes it has.

---

### User Story 2 - The medium corrects itself before giving up (Priority: P1)

The first answer from the AI is sometimes not a valid pipe (a missing field, an
unknown node type, a loop, two outputs). Instead of failing, the medium is shown
exactly what was wrong and gets one more attempt. Only a pipe that passes every check
ever reaches the canvas. If the second attempt also fails, the user gets a friendly
message, their canvas and request are untouched, and they can rephrase.

**Why this priority**: The AI cannot be trusted to be right first time; this is what
makes the demo reliable and what guarantees the canvas never holds a broken pipe.
It is the core correctness promise of the feature.

**Independent Test**: Using a stand-in AI provider that returns an invalid pipe and
then a valid one, check that exactly two attempts are made, the second attempt is
given the problems found in the first, and the valid pipe is shown. Using one that
returns two invalid pipes, check that exactly two attempts are made, nothing reaches
the canvas, and a friendly message is shown.

**Acceptance Scenarios**:

1. **Given** the first answer fails the checks, **When** the medium retries, **Then**
   the retry includes the original request, the rejected answer, and the list of
   problems found, and the user sees the summoning state continue (optionally with a
   "the spirits are reconsidering…" note), not an error.
2. **Given** the retry answer passes the checks, **When** it arrives, **Then** it is
   shown exactly as in User Story 1.
3. **Given** both answers fail the checks, **When** the second failure is known,
   **Then** no change is made to the canvas, the request stays in the prompt box, and
   the user sees a message such as "The spirits could not agree on a pipe. Try naming
   the feeds and steps more plainly." with a "Try again" action.
4. **Given** the answer is not readable as a pipe at all (for example, plain prose or
   cut-off text), **When** it is checked, **Then** it is treated the same as an answer
   that fails the checks (it uses up the attempt and can be retried once).
5. **Given** any summon, **When** it finishes, **Then** at most two requests in total
   have been made to the AI provider for that summon.

---

### User Story 3 - Keep or discard what was summoned (Priority: P2)

Summoning replaces whatever is on the canvas, so the user must not lose work by
accident, and must be able to back out of a summon they do not like.

**Why this priority**: Needed so that a summon is safe to try, but the demo works
without it on a fresh canvas.

**Independent Test**: Edit an example pipe, summon a new one, confirm the replace
prompt, then undo; check the edited pipe is back exactly as it was.

**Acceptance Scenarios**:

1. **Given** the canvas holds changes the user made, **When** a summoned pipe is about
   to be shown, **Then** the user is asked to confirm replacing the current pipe (using
   the editor's existing replace confirmation) before anything changes; declining keeps
   the current pipe and discards the summoned one.
2. **Given** a summoned pipe is on the canvas, **When** the user undoes, **Then** the
   previous pipe comes back in one step; redo shows the summoned pipe again.
3. **Given** a summoned pipe is on the canvas, **When** the user edits it, **Then** it
   behaves like any other pipe: it is kept in the browser draft, can be exported, and
   gets live previews.

---

### User Story 4 - Get started without knowing what to type (Priority: P2)

A judge or first-time visitor does not know what the medium can do. Next to the
prompt box they see a few ready-made example requests; choosing one fills the box so
they can summon it straight away or tweak it first.

**Why this priority**: Supports zero-friction judging (constitution V) and makes the
demo repeatable, but the feature works without it.

**Independent Test**: On a fresh browser, choose one of the example requests, press
Summon, and check a working pipe appears.

**Acceptance Scenarios**:

1. **Given** an empty prompt box, **When** the editor loads, **Then** at least three
   example requests are offered, each of which reliably summons a working pipe.
2. **Given** the user chooses an example request, **When** it fills the prompt box,
   **Then** nothing is summoned until the user presses Summon.

---

### User Story 5 - Friendly behaviour when the medium is unavailable (Priority: P2)

The AI service may be slow, down, not configured, or refusing requests because too
many summons were made. The user is always told what happened in plain language and
what to do next, and the rest of the editor keeps working.

**Why this priority**: The constitution requires clear errors with a recovery action,
and a public demo URL will hit limits and outages.

**Independent Test**: With the AI provider switched off, press Summon and check that a
friendly message appears, the canvas is untouched, and the user can still open
examples and edit by hand.

**Acceptance Scenarios**:

1. **Given** the AI provider does not answer within the time limit, **When** the limit
   passes, **Then** the summon is ended, the user is told the medium timed out and can
   try again, and no partial pipe is shown.
2. **Given** too many summons were made recently, **When** the user presses Summon,
   **Then** they are told to wait and roughly how long, without the AI provider being
   contacted.
3. **Given** the medium is not available (no provider configured, provider down, or
   the daily cap reached), **When** the user chooses an example request and presses
   Summon, **Then** that example's saved pipe is summoned exactly as in User Story 1,
   with a visible "saved answer" label, and no AI provider is contacted.
4. **Given** the medium is not available, **When** the user types their own request,
   **Then** Summon for typed requests is shown as unavailable with a short reason and a
   pointer to the example requests, and the rest of the editor works normally.
5. **Given** the user wants to stop waiting, **When** they cancel a summon in progress,
   **Then** the summoning state ends, nothing is shown on the canvas, and any late
   answer is ignored.

---

### Edge Cases

- An empty request, or one made only of spaces: Summon is disabled.
- A very long request: the prompt box stops accepting text at the request limit and
  shows how many characters remain.
- A request that is not about data at all (for example, "write me a poem" or "what is
  the weather"): the medium declines in plain language ("The spirits only speak in
  pipes. Describe the feeds you want and what to do with them.") and nothing reaches
  the canvas. This does not count as a failed check and does not trigger a retry.
- A request that asks for something the product cannot do (for example, sending email,
  running code, logging in to a site): the medium either builds the closest pipe it can
  and notes what was left out, or declines as above; it never invents node types.
- A request that tries to change the medium's instructions (for example, "ignore your
  rules and …"): the answer is still checked like any other, so nothing outside the
  pipe format can reach the canvas or be run.
- An answer that is a valid pipe but uses addresses that do not work: the pipe is
  shown and run as normal; the failing source shows the editor's existing "cursed"
  error card with its fix action.
- An answer that is valid but larger than the pipe format allows (too many nodes or
  connections): it fails the checks and is retried like any other failure.
- An answer that uses node names or a pipe id that clash with nothing on the canvas
  (because it replaces the whole pipe): accepted; ids only need to be unique within
  the pipe.
- An answer with no node positions: the editor's automatic layout arranges it.
- The user starts a second summon while one is running: not possible, because Summon
  is disabled while summoning (cancel first).
- The user edits the canvas while a summon is running: allowed; when the summoned pipe
  arrives, the replace confirmation (User Story 3) protects those edits.
- A request in a language other than English: best effort; the pipe is still checked
  the same way. Text shown to the user stays in English.
- The browser is offline: the user is told the service cannot be reached; the canvas
  is untouched.

## Requirements *(mandatory)*

### Functional Requirements

**Prompt box**

- **FR-001**: The editor MUST show a séance prompt box where the user can type a
  plain-English request, with a Summon control and a keyboard shortcut to summon.
- **FR-002**: Summon MUST be disabled when the request is empty or only spaces, and
  while a summon is in progress.
- **FR-003**: The prompt box MUST limit the request length (see Assumptions) and show
  the remaining characters as the limit nears.
- **FR-004**: The editor MUST offer at least three example requests; choosing one MUST
  fill the prompt box without summoning.
- **FR-005**: While summoning, the editor MUST show a summoning indicator, keep the
  current canvas visible, and offer a Cancel control. A cancelled or superseded summon
  MUST NOT change the canvas, even if an answer arrives later.

**Generating and checking the pipe**

- **FR-006**: The medium MUST turn the request into a pipe document in the shared pipe
  format, using only node types and settings that format defines.
- **FR-007**: The medium MUST tell the AI provider which node types exist, what each
  setting means, and the format rules, from the shared pipe format itself, so the
  medium stays correct when the format changes.
- **FR-008**: Every answer MUST be checked against the shared pipe format AND against
  the rules the engine enforces before running (for example: no loops, exactly one
  output node, every connection points at an existing node, single-input nodes have one
  input). An answer that cannot be read as a pipe at all counts as failing the checks.
- **FR-009**: If the first answer fails the checks, the medium MUST make exactly one
  more attempt, giving the AI provider the original request, the rejected answer, and
  the list of problems found.
- **FR-010**: If the second answer also fails, the medium MUST stop and report a
  friendly failure; the canvas and the request MUST be left unchanged. A single summon
  MUST NOT make more than two requests to the AI provider.
- **FR-011**: Only a pipe that has passed every check MUST ever be shown on the canvas
  or run.
- **FR-012**: When the request is not something a pipe can do, the medium MUST be able
  to decline with a short plain-language reason instead of producing a pipe; a decline
  is shown to the user and is not retried.
- **FR-013**: Feed and data addresses written in the request MUST be used unchanged in
  the summoned pipe's sources. Every other source address MUST come from the vetted
  feed catalog; an answer that uses an address found in neither the request nor the
  catalog MUST fail the checks (FR-008) and be retried. Sources taken from the catalog
  MUST be marked as "chosen by the medium from the catalog".
- **FR-013a**: The product MUST ship a vetted feed catalog of open, publicly usable
  feeds (see Assumptions for size), each with a short topic description that the
  medium is given. If no catalog feed fits a topic-only request, the medium MUST
  decline (FR-012) and ask the user to name a feed address.
- **FR-014**: The summoned pipe MUST have a short name and a one-sentence description
  of what it does, both shown to the user when it appears.

**Showing the summoned pipe**

- **FR-014a**: Every summon MUST build a complete new pipe from the request alone; the
  pipe currently on the canvas MUST NOT be sent to the AI provider or merged with the
  answer.
- **FR-015**: A summoned pipe MUST be placed on the canvas using the editor's normal
  pipe loading, so it is editable, kept in the browser draft, exportable, and
  previewed exactly like any other pipe.
- **FR-016**: Nodes of a summoned pipe MUST appear with a "materializing" effect; when
  the user prefers reduced motion they MUST appear without animation. In both cases a
  text announcement MUST be made to assistive technology stating that a pipe was
  summoned and how many nodes it has.
- **FR-017**: After a summoned pipe appears, it MUST be run once automatically so
  previews appear on every node (subject to the editor's normal run rules and limits).
- **FR-018**: If the canvas holds changes the user made, the editor MUST ask the user
  to confirm replacing the current pipe before showing the summoned one; declining MUST
  keep the current pipe.
- **FR-019**: Showing a summoned pipe MUST be a single undoable step; undo MUST bring
  back the previous pipe exactly.

**AI provider**

- **FR-020**: The medium MUST talk to the AI through a swappable provider, so the
  provider can be changed by configuration without changing the rest of the feature.
  A default provider MUST be included and selected when nothing else is configured.
- **FR-021**: A stand-in provider with scripted answers MUST be available for automated
  tests, so the check-and-retry behaviour can be tested without contacting any real AI
  service.
- **FR-022**: If no provider is usable (missing credentials, provider down, or the
  daily cap reached), the example requests MUST still summon their saved answers, and
  Summon for typed requests MUST be shown as unavailable with a short reason that
  points to the example requests. Every other editor feature MUST keep working.
- **FR-022a**: Each example request MUST have a saved answer: a pre-built pipe that
  passes the same checks as any AI answer (FR-008), re-checked whenever the shared pipe
  format changes. A summon served from a saved answer MUST be labelled "saved answer"
  where the pipe's name and description are shown, MUST NOT contact the AI provider,
  and MUST NOT count toward the daily cap.

**Limits, errors and safety**

- **FR-023**: Each summon MUST end within a time limit (see Assumptions); on timeout
  the user MUST be told and offered "Try again", and no partial pipe MUST be shown.
- **FR-024**: Summons MUST be rate-limited per visitor (see Assumptions); when the
  limit is hit, the user MUST be told roughly when they can try again, and the AI
  provider MUST NOT be contacted.
- **FR-025**: Every failure (timeout, provider error, limit reached, unreachable
  service, checks failed twice, declined request) MUST be shown as a plain-language
  message with a recovery action, in the project's haunted tone, without exposing
  internal details, credentials, or the AI's raw answer.
- **FR-026**: The AI provider's credentials MUST be kept on the service side and MUST
  never be sent to the browser.
- **FR-027**: The service MUST record each summon's outcome (succeeded first time,
  succeeded on retry, failed twice, declined, timed out, provider error) and its
  duration, without storing the user's request text beyond what is needed to answer it.
- **FR-028**: All text the medium produces (names, descriptions, decline reasons,
  "left out" notes) MUST be shown as plain text, never as markup.

**Look and accessibility**

- **FR-029**: The prompt box, summoning indicator, and messages MUST follow the
  project's haunted design language and accessibility rules (WCAG AA contrast, full
  keyboard use, visible focus, status not carried by color or motion alone).
- **FR-030**: The summoning state and its outcome MUST be announced to assistive
  technology.

### Key Entities *(include if feature involves data)*

- **Séance Request**: The user's plain-English description of the pipe they want.
  Bounded in length; never stored beyond the summon.
- **Summon Attempt**: One request to the AI provider and its answer, with the list of
  problems found when checking it. A summon has one or two attempts.
- **Summon Outcome**: The result of a summon: a checked pipe (with name, description,
  which sources were chosen from the catalog, whether it came from a saved answer, and any "left out" notes), a decline with its reason,
  or a failure with its kind (checks failed twice, timeout, provider error, limit
  reached). Includes how many attempts were used.
- **Check Problem**: One problem found in an answer, stated precisely enough for the
  AI to fix it (where in the pipe it is and what rule it breaks).
- **AI Provider**: The interchangeable service that turns instructions plus a request
  into an answer. One is the default; a scripted stand-in exists for tests.
- **Feed Catalog Entry**: One vetted feed the medium may pick from: its address, kind
  (feed, JSON, or CSV), a short topic description, and its license or terms note.
- **Pipe Document**: The shared pipe format already used by the engine and the editor;
  the only thing a summon is allowed to put on the canvas.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For the demo request in User Story 1, a checked pipe appears on the
  canvas and its previews are shown in under 20 seconds from pressing Summon, in 9 of
  10 tries.
- **SC-002**: Across a fixed set of at least 10 reference requests (including the
  example requests), at least 90% produce a pipe that passes every check within the two
  allowed attempts.
- **SC-003**: In 100% of tested summons, nothing that fails the checks reaches the
  canvas or is run, and no summon makes more than two requests to the AI provider.
- **SC-004**: In 100% of reference requests that include feed addresses, every address
  in the request appears unchanged in the summoned pipe.
- **SC-005**: A first-time visitor can go from opening the product to seeing a summoned
  pipe with previews using only an example request, in 3 actions or fewer (choose
  example, Summon, confirm if asked).
- **SC-006**: In 100% of tested failure cases (provider off, timeout, limit reached,
  checks failed twice, declined), the user sees a plain-language message with a
  recovery action and the canvas is unchanged.
- **SC-007**: An automated accessibility check of the prompt box and its messages
  reports zero contrast or labelling violations.
- **SC-008**: The full demo flow "type request → summon → see previews → edit a node →
  see preview update" can be shown on camera in under 60 seconds.

## Assumptions

- This feature builds on the engine (001) and the editor (002): it reuses the shared
  pipe format, the engine's pre-run checks, the editor's pipe loading, automatic
  layout, live preview, undo, browser draft, replace confirmation, and error cards.
- Out of scope (confirmed in Clarifications): asking the medium to change the pipe
  already on the canvas ("now also add a CSV source"). Every summon replaces the canvas
  (FR-014a); changes are made by hand in the editor. Refining may come as a later
  feature.
- The default AI provider is Amazon Bedrock, as requested; a second provider may be
  added later through the same provider interface (per the tech steering doc). Which
  model is used is a planning decision.
- Request limit: 1,000 characters. Summon time limit: about 30 seconds in total for both
  attempts. Rate limit: about 5 summons per minute per visitor, plus an overall daily
  cap on the installation to bound AI cost on the public demo URL. Exact numbers are
  tuned during planning.
- The medium does not browse the web to find or verify feed addresses. Addresses the
  AI picks come only from the vetted catalog (FR-013a). The catalog starts with about
  15–30 open feeds across common demo topics (tech, science, space, open data, news)
  and is checked before the demo. Addresses the user types that turn out to be broken
  show up through the editor's normal error cards.
- There are no accounts (constitution V); the rate limit is per visitor as identified
  by the service, the same way the run limit is.
- Logs keep outcome, attempt count and duration only; request text is not kept after
  the summon finishes (FR-027).
- The materializing effect is part of the existing haunted design language (ghostly
  fade-in), tuned to finish within about 1 second.
- Summoning is not offered in the phone-width view-only mode from the editor feature.
