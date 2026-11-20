# Feature Specification: Tombstone Publish (Share a Pipe as a Link, a Feed and a Page)

**Feature Branch**: `004-tombstone-publish`

**Created**: 2026-11-19

**Status**: Draft

**Input**: User description: "Save pipe, publish at /p/{id}.json and /p/{id}.rss, read-only share page with run button."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Publish a pipe and get its links (Priority: P1)

A curator has built a pipe (by hand or by summoning it) and wants other people, and
their feed reader, to use it. They press **Publish** in the editor. The pipe is saved on
the service and the editor shows three links that belong together: a share page, a JSON
feed and an RSS feed. Each link has a Copy button. No account or sign-in is needed.

**Why this priority**: This is step 4 of the demo story ("Resurrection output") and the
point at which a pipe stops being a private draft. Nothing else in this feature works
without it.

**Independent Test**: In a fresh browser, open an example pipe, press Publish, and check
that three links appear, that each can be copied, and that the share link opens in a new
browser profile.

**Acceptance Scenarios**:

1. **Given** a pipe that passes the editor's checks, **When** the user presses Publish,
   **Then** a "publishing" state is shown, and when it ends the three links (share page,
   JSON, RSS) are shown with a Copy button each, and the outcome is announced to
   assistive technology.
2. **Given** a pipe with problems the editor already reports (a loop, no source, an
   invalid setting), **When** the user looks at Publish, **Then** it is disabled and says
   why, and nothing is saved.
3. **Given** a pipe that was just summoned from a plain-English request, **When** the user
   presses Publish, **Then** it publishes exactly like a hand-built pipe.
4. **Given** the service is unreachable, refuses the pipe as too large, or the user has
   published too often, **When** they press Publish, **Then** they see a friendly message
   that says what happened and what to do next, and their pipe on the canvas is untouched.
5. **Given** the user publishes the same pipe twice, **When** both finish, **Then** they
   get two separate sets of links, and neither replaces the other.

---

### User Story 2 - Anyone can read the published feed (Priority: P1)

A reader (a person, a script, or a feed reader app) opens the JSON link or the RSS link
and gets the pipe's current items, newest data first as the pipe defines. The feed is
produced fresh enough to be useful, and a broken source does not make the whole feed
fail.

**Why this priority**: "Publish as an endpoint anyone can use" is the product's reason to
exist for the non-developer curator ("show me only X, every morning"). It is also what
makes a published pipe valuable outside the product.

**Independent Test**: Publish an example pipe, open its JSON link and its RSS link with no
browser state, and check that both return the same items, that the RSS is accepted by a
feed reader, and that unknown links give a clear error.

**Acceptance Scenarios**:

1. **Given** a published pipe, **When** anyone opens its JSON link, **Then** they get the
   pipe's name and description, the time the feed was produced, and its items (title,
   link, published date, summary, and any extra fields), with no sign-in.
2. **Given** a published pipe, **When** anyone opens its RSS link, **Then** they get a
   valid RSS feed of the same items, with the pipe's name and description as the feed's
   title and description and a link back to the share page.
3. **Given** a pipe whose sources partly fail, **When** its feed is read, **Then** the
   items from the healthy sources are still returned, and the JSON feed lists which
   sources failed and why in plain words. The RSS feed carries the items only.
4. **Given** a pipe whose output is empty, **When** its feed is read, **Then** a valid,
   empty feed is returned (not an error).
5. **Given** a pipe where every source fails, **When** its feed is read, **Then** the
   reader gets a clear "temporarily unavailable" error that says to try again later
   (not a feed that looks empty), so a feed reader keeps its old items.
6. **Given** a link that never existed, was unpublished, or expired, **When** anyone opens
   its JSON, RSS or share link, **Then** they get a clear "this pipe is gone" answer, and
   no information about any other pipe.
7. **Given** many readers open the same feed in a short time, **When** the results are
   still fresh, **Then** they all get the same items without each causing a new round of
   fetching from the sources.

---

### User Story 3 - A read-only share page with a Run button (Priority: P1)

A friend (or a judge) opens the share link. They see the pipe's name and description, the
pipe laid out as connected nodes they can look at but not change, and a **Run** button.
Pressing it runs the pipe and shows each node's status and item count and the final list
of items. No sign-in is needed, and it works on a phone.

**Why this priority**: The "tombstone URL" opened on a phone is the closing scene of the
demo video, and it is how a viewer understands what a pipe does before trusting its feed.

**Independent Test**: Open a share link on a phone-sized screen with no browser state,
check that the pipe is shown and cannot be edited, press Run, and check that statuses and
items appear.

**Acceptance Scenarios**:

1. **Given** a published pipe, **When** a visitor opens its share link, **Then** they see
   its name, description and node graph, with the same haunted look as the editor, and
   nothing on the page lets them change the pipe.
2. **Given** the share page, **When** the visitor presses Run, **Then** a running
   indicator appears, and when it ends each node shows its status and item count, and the
   final items are listed with title, link, date and summary.
3. **Given** a run where a source fails, **When** the result arrives, **Then** that node
   shows the error message in plain words, healthy results still appear, and the page
   offers no way to edit the pipe (the "fix" action of the editor is replaced by a note
   that the page is read-only).
4. **Given** the share page is opened for a pipe that is gone, **When** it loads, **Then**
   the visitor sees a friendly "this pipe has been laid to rest" message and a way to the
   product's home page.
5. **Given** a phone-sized screen, **When** the page loads, **Then** the graph can be
   panned and zoomed, Run works, and the items are readable without sideways scrolling.
6. **Given** items from third-party sources, **When** they are shown, **Then** all their
   text is plain text, and a link opens only when clicked, in a new tab, and only for
   web addresses.
7. **Given** the visitor wants to know what feed address to use, **When** they look at the
   page, **Then** the JSON and RSS links are shown with Copy buttons.

---

### User Story 4 - Update or unpublish your own pipe (Priority: P2)

The curator improves a pipe and wants the published links to show the new version, or
wants to take it down. Because there are no accounts, the browser that published it
keeps a private manage key, and only that browser (or someone given the key) can update or
unpublish it.

**Why this priority**: Without it a published pipe can never be corrected or removed,
which is a trust problem, but the demo works without it.

**Independent Test**: Publish a pipe, change a node, press Update on the published pipe,
and check that the same links now return the new items. Then press Unpublish and check
that all three links say the pipe is gone.

**Acceptance Scenarios**:

1. **Given** a pipe this browser has published, **When** the user opens the editor with
   it, **Then** the editor shows that it is published, with its links, and offers
   **Update** and **Unpublish**.
2. **Given** a published pipe edited in the editor, **When** the user presses Update,
   **Then** the same links now serve the new version, and the old version is no longer
   available.
3. **Given** a published pipe, **When** the user presses Unpublish and confirms, **Then**
   the share page, JSON and RSS links all answer "this pipe is gone", and the editor
   returns to the unpublished state.
4. **Given** a visitor without the manage key, **When** they try to update or unpublish a
   pipe, **Then** the service refuses and nothing changes.
5. **Given** the user wants to manage the pipe from another browser, **When** they use
   the "copy my manage key" action and enter it there, **Then** that browser can update
   and unpublish too.
6. **Given** the browser's stored data was cleared and the key is lost, **When** the user
   wants to change the published pipe, **Then** the editor explains that the old link can
   no longer be managed from here and offers to publish a new copy instead.

---

### User Story 5 - Open a copy in the editor (Priority: P3)

A visitor to a share page likes the pipe and wants to build on it. A button on the page
opens the product's editor with a copy of the pipe as their own draft, leaving the
published one unchanged.

**Why this priority**: It turns a viewer into a curator, but the feature is complete
without it.

**Independent Test**: Open a share link, press the copy button, and check that the editor
opens with the same pipe, that changing it does not change the published one, and that
existing work is protected by the usual confirmation.

**Acceptance Scenarios**:

1. **Given** a share page, **When** the visitor presses "Open a copy in the editor",
   **Then** the editor opens with an identical, editable copy that is not linked to the
   published pipe.
2. **Given** the visitor has unsaved work in the editor, **When** they open a copy,
   **Then** they are asked to confirm replacing it first, and can undo afterwards.

---

### Edge Cases

- A pipe that fails the checks when it is published (the editor's checks passed but the
  service's did not): publishing is refused with the list of problems, and nothing is
  saved.
- A pipe that is too large for the service to accept: refused with a friendly message.
- A source that is very slow: each feed or run ends within a time limit, and the slow
  source is reported as failed while the rest are still served.
- A source that returns a huge number of items: the feed is cut to a fixed number of items
  (see Assumptions) and says so in the JSON feed.
- A pipe pointing at a private or internal address: the existing fetching protections
  apply, the source is reported as failed, and nothing from inside the service's network is
  ever returned.
- Item text with characters that are special in feeds (angle brackets, ampersands, quotes,
  emoji, control characters): the RSS stays valid, and the text is never treated as markup.
- Item links that are not web addresses: they are shown or served as plain text, never as
  clickable or feed links.
- The same published link is hammered by a script: results are reused while fresh, and
  per-visitor limits protect the service; limited readers get a clear "slow down" answer
  with when to try again.
- Someone guesses link addresses: addresses are hard to guess, and an unknown one reveals
  nothing.
- A pipe uses a source that needs a secret or login: not supported (the pipe format has no
  way to hold one), so it can never leak through publishing.
- The visitor's browser blocks storage: the share page still works (it needs none), and
  the editor tells the publisher that the manage key could not be kept, and shows it once
  so it can be copied by hand.
- A published pipe is opened while the service is restarting or the store is unreachable:
  a friendly "temporarily unavailable" answer, never a half-formed feed.
- The publisher edits the pipe on their canvas after publishing: the published one does
  not change until they press Update.

## Requirements *(mandatory)*

### Functional Requirements

**Publishing**

- **FR-001**: The editor MUST offer a Publish action that saves the current pipe on the
  service and returns three links: a share page, a JSON feed and an RSS feed.
- **FR-002**: Publish MUST be disabled, with the reason shown, while the pipe has problems
  the editor already reports or has no source node.
- **FR-003**: The service MUST check a pipe against the shared pipe format and the engine's
  pre-run rules before saving it, and MUST refuse one that fails, with the problems listed. A pipe with no source node is
  refused the same way.
- **FR-004**: Each publish MUST create a new published pipe with its own unguessable
  address; publishing never replaces another published pipe.
- **FR-005**: Publishing MUST need no account or sign-in.
- **FR-006**: The editor MUST show the three links with a Copy button for each, announce the
  outcome to assistive technology, and keep the user's canvas unchanged.
- **FR-007**: A published pipe MUST be a snapshot of the pipe at the time of publishing (or
  of the last Update): later edits on the canvas MUST NOT change it.
- **FR-008**: The service MUST limit how often one visitor can publish, and MUST refuse a
  pipe above a size limit; both refusals MUST be friendly and say what to do next.

**Feeds**

- **FR-009**: Opening the JSON link MUST return the pipe's name, description, the time the
  feed was produced, the items, and the list of failed sources with plain-language reasons.
- **FR-010**: Opening the RSS link MUST return a valid RSS feed of the same items, titled
  and described with the pipe's name and description, linking back to the share page.
- **FR-011**: Feeds MUST be produced by running the published pipe, and a feed MUST be no
  older than the freshness window (see Assumptions); readers within the window MUST get the
  same result without causing new fetching from the sources.
- **FR-012**: When some sources fail, the feeds MUST still return the items from the healthy
  ones; when the output is empty the feeds MUST be valid and empty; when every source
  fails the feeds MUST answer "temporarily unavailable" instead of an empty feed.
- **FR-013**: Feeds MUST include at most the fixed number of items (see Assumptions), and
  the JSON feed MUST say when it was cut short.
- **FR-014**: Feed text MUST be escaped so that it can never be read as markup, and feed
  links MUST only be web addresses.
- **FR-015**: A link that never existed, was unpublished, or has expired MUST answer "this
  pipe is gone" on all three links, revealing nothing about other pipes.
- **FR-016**: Feeds MUST be readable without sign-in, from any origin (so other web pages
  can use them), and MUST be limited per reader with a friendly "slow down" answer.

**Share page**

- **FR-017**: The share page MUST show the pipe's name, description and node graph in the
  project's haunted design, and MUST NOT let the visitor change the pipe.
- **FR-018**: The share page MUST have a Run button that runs the published pipe and shows
  each node's status and item count and the final items with title, link, date and summary.
- **FR-019**: A node that fails MUST show its plain-language error; the editor's "fix"
  action MUST be replaced by a read-only note.
- **FR-020**: The share page MUST show the JSON and RSS links with Copy buttons and an
  "Open a copy in the editor" action.
- **FR-021**: All third-party text on the share page MUST be shown as plain text, and a
  link MUST open only when clicked, in a new tab, and only for web addresses.
- **FR-022**: The share page MUST work on phone-sized screens (pan and zoom the graph, Run,
  readable items) and MUST need no sign-in and no browser storage.

**Managing**

- **FR-023**: On publishing, the service MUST give the publisher a private manage key, and
  the editor MUST keep it in the browser and show it once so it can be copied.
- **FR-024**: A published pipe MUST be updated or unpublished only with its manage key;
  without it, the service MUST refuse and change nothing.
- **FR-025**: Update MUST make the same three links serve the new version; Unpublish MUST
  make all three answer "this pipe is gone". Both MUST be confirmed by the user in the
  editor first when they cannot be undone.
- **FR-026**: The user MUST be able to copy their manage key and enter it in another
  browser to manage the pipe there; if the key is lost, the editor MUST say so and offer to
  publish a new copy.
- **FR-027**: "Open a copy in the editor" MUST load an identical, unlinked, editable copy
  and MUST ask for confirmation first when it would replace unsaved work.

**Safety and operations**

- **FR-028**: Published pipes MUST be stored as the pipe definition only: no results, no
  visitor data, and no secrets.
- **FR-029**: The service MUST NOT store which visitor read a feed or ran a pipe beyond
  what is needed for the limits (see Assumptions).
- **FR-030**: Every failure (service unreachable, pipe refused, limit reached, pipe gone,
  feed unavailable) MUST be shown as a plain-language message with a recovery action, in
  the project's haunted tone, without internal details.
- **FR-031**: The editor's Publish area and the share page MUST follow the project's
  accessibility rules (WCAG AA contrast, full keyboard use, visible focus, status not
  carried by color or motion alone, reduced motion respected).

### Key Entities *(include if feature involves data)*

- **Published Pipe**: A pipe saved for sharing. It has an unguessable address, the pipe
  definition as it was at publish time, when it was published and last updated, and when it
  was last opened. It does not hold results.
- **Manage Key**: A private secret given to the publisher once, needed to update or
  unpublish one published pipe. Only a way to check it is kept by the service.
- **Share Links**: The three addresses of one published pipe: the share page, the JSON feed
  and the RSS feed.
- **Feed Snapshot**: The items and the list of failed sources produced by one run of a
  published pipe, reused for the freshness window. It is temporary and is not the pipe.
- **Pipe Document**: The shared pipe format already used by the engine, the editor and the
  medium; the only thing that can be published.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time user can go from an open example pipe to three copyable links in
  3 actions or fewer, and in under 10 seconds from pressing Publish.
- **SC-002**: For 100% of published example pipes, the JSON feed and the RSS feed carry the
  same items as a run of the pipe at the same moment, and the RSS feed passes an
  independent RSS validator.
- **SC-003**: Within the freshness window, 100 readers opening the same feed cause at most
  one round of fetching from the pipe's sources.
- **SC-004**: A visitor with no browser state who opens a share link on a phone-sized
  screen sees the pipe and its Run button in under 3 seconds, and sees run results within
  the time a normal run takes.
- **SC-005**: In 100% of tested cases, a visitor without the manage key cannot change or
  remove a published pipe, and a link that was unpublished answers "gone" on all three
  addresses.
- **SC-006**: In 100% of tested cases with hostile item text (markup, scripts, huge text,
  odd characters, non-web links), the share page and both feeds stay valid and show or serve
  no markup and no non-web links.
- **SC-007**: In 100% of tested failure cases (service unreachable, pipe refused, limit
  reached, pipe gone, every source failing), the user or reader gets a plain-language
  message with a recovery action or a clear status, and the editor canvas is unchanged.
- **SC-008**: An automated accessibility check of the Publish area and the share page
  reports zero contrast or labelling violations.
- **SC-009**: The demo closing scene "publish, open the tombstone URL on a phone, press
  Run" can be shown on camera in under 30 seconds.

## Assumptions

- This feature builds on the engine (001), the editor (002) and the medium (003): it reuses
  the shared pipe format, the engine's pre-run checks and runner, the editor's canvas, node
  cards, error cards, undo and replace confirmation, and the existing request limits and
  fetching protections.
- Published pipes are **unlisted**: anyone with the link can read and run them, and there is
  no public directory or search. Because there are no accounts (constitution V), the manage
  key is the only form of ownership.
- The JSON and RSS links serve the pipe's **results** (its items), not its definition. The
  definition is visible as the graph on the share page and is available through "Open a
  copy in the editor".
- Defaults, to be tuned in planning: a feed never reaches a reader older than 5 minutes (the
  server reuses a result for 4 minutes and a reader's HTTP cache may keep it 1 more); a feed
  or run ends within 30 seconds; a feed carries at most 100 items; a pipe is accepted up to
  the size the engine already accepts; one visitor can publish at most 10 pipes per hour,
  read a feed at most 60 times per minute, open share pages at the existing read limit and
  press Run at the existing run limit; a published pipe that nobody has opened for 90 days is
  removed.
- The service keeps only what the limits need (a short-lived count per visitor), and keeps
  no record of who read a feed (FR-029).
- Pressing Run on the share page shows the shared result of a run made at most 4 minutes ago,
  with an "as of" time, so that a public page cannot be used to trigger unlimited fetching.
- "Unlisted" also means search engines are asked not to index share pages or feeds (a
  `noindex` instruction on both).
- If the browser's data is cleared, the manage key is lost unless it was copied; that is
  accepted for v1, and publishing a new copy is the recovery.
- Scheduled runs, change notifications and a public gallery of published pipes are out of
  scope (the schedule feature is a later stretch goal).
- Editing a published pipe from the share page is out of scope; copies are made through the
  editor.
- The share page uses the same design tokens and read-only canvas mode as the editor's
  phone-width view; it adds no new visual language.
