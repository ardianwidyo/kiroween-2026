# Requirements: Tombstone Publish

Mirrors `specs/004-tombstone-publish/spec.md`. Format: EARS ("WHEN … THE SYSTEM SHALL …").
"THE SYSTEM" is the editor and share page in `apps/web` plus the publish service in
`apps/api`. The pipe format, the engine's pre-run checks and runner, the editor canvas and
the existing limits are used unchanged.

## US1 — Publish a pipe and get its links (P1, MVP)

- **R1.1 (FR-001)** WHEN the user presses Publish, THE SYSTEM SHALL save the current pipe on the service and return three links: a share page, a JSON feed and an RSS feed.
- **R1.2 (FR-002)** WHILE the pipe has problems the editor reports or has no source node, THE SYSTEM SHALL disable Publish and show why.
- **R1.3 (FR-003)** WHEN a pipe is published, THE SYSTEM SHALL check it against the shared pipe format and the engine's pre-run rules, and SHALL refuse a pipe that fails or has no source node, with the problems listed.
- **R1.4 (FR-004)** WHEN a pipe is published, THE SYSTEM SHALL create a new published pipe with its own unguessable address, and SHALL NOT replace any other published pipe.
- **R1.5 (FR-005)** THE SYSTEM SHALL need no account or sign-in to publish.
- **R1.6 (FR-006)** WHEN a publish ends, THE SYSTEM SHALL show the three links with a Copy button each, announce the outcome to assistive technology, and keep the user's canvas unchanged.
- **R1.7 (FR-007)** THE SYSTEM SHALL keep a published pipe as a snapshot of the pipe at publish (or last Update) time, so that later canvas edits do not change it.
- **R1.8 (FR-008)** WHEN a visitor publishes too often or the pipe is too large, THE SYSTEM SHALL refuse with a friendly message that says what to do next.
- **R1.9 (SC-001)** THE SYSTEM SHALL let a first-time user get three links in 3 actions or fewer, in under 10 seconds from pressing Publish.

## US2 — Anyone can read the published feed (P1)

- **R2.1 (FR-009)** WHEN anyone opens the JSON link, THE SYSTEM SHALL return the pipe's name and description, the time the feed was produced, the items, and the failed sources with plain reasons.
- **R2.2 (FR-010)** WHEN anyone opens the RSS link, THE SYSTEM SHALL return a valid RSS feed of the same items, titled and described with the pipe's name and description and linking to the share page.
- **R2.3 (FR-011, SC-003)** THE SYSTEM SHALL produce feeds by running the published pipe, SHALL keep every feed no older than the freshness window, and SHALL let many readers within the window share one run.
- **R2.4 (FR-012)** WHEN some sources fail, THE SYSTEM SHALL still return the healthy items; WHEN the output is empty, a valid empty feed; WHEN every source fails, a "temporarily unavailable" error instead of an empty feed.
- **R2.5 (FR-013)** THE SYSTEM SHALL cut a feed to at most 100 items and say so in the JSON feed.
- **R2.6 (FR-014, SC-006)** THE SYSTEM SHALL escape feed text so it is never read as markup, and SHALL serve item links that are not web addresses as no link.
- **R2.7 (FR-015)** WHEN an address never existed, was unpublished or has expired, THE SYSTEM SHALL answer "this pipe is gone" on all three links, identically, revealing nothing about other pipes.
- **R2.8 (FR-016)** THE SYSTEM SHALL serve the feeds without sign-in and to any origin, and SHALL limit each reader with a friendly "slow down" answer.

## US3 — A read-only share page with a Run button (P1)

- **R3.1 (FR-017)** WHEN a visitor opens a share link, THE SYSTEM SHALL show the pipe's name, description and node graph in the haunted design, and SHALL NOT let the visitor change the pipe.
- **R3.2 (FR-018)** WHEN the visitor presses Run, THE SYSTEM SHALL show each node's status and item count and the final items with title, link, date and summary.
- **R3.3 (FR-019)** WHEN a node fails, THE SYSTEM SHALL show its plain-language error and replace the editor's fix action with a read-only note.
- **R3.4 (FR-020)** THE SYSTEM SHALL show the JSON and RSS links with Copy buttons and an "Open a copy in the editor" action.
- **R3.5 (FR-021)** THE SYSTEM SHALL show all third-party text as plain text, and open a link only when clicked, in a new tab, and only for web addresses.
- **R3.6 (FR-022, SC-004)** THE SYSTEM SHALL work on phone-sized screens with no sign-in and no browser storage, and show the pipe in under 3 seconds.

## US4 — Update or unpublish your own pipe (P2)

- **R4.1 (FR-023)** WHEN a pipe is published, THE SYSTEM SHALL give the publisher a private manage key, keep it in the browser, and show it once.
- **R4.2 (FR-024, SC-005)** THE SYSTEM SHALL update or unpublish a published pipe only with its manage key, and SHALL refuse and change nothing otherwise.
- **R4.3 (FR-025)** WHEN the user updates or unpublishes after confirming, THE SYSTEM SHALL make the same links serve the new version, or make all three answer "this pipe is gone".
- **R4.4 (FR-026)** THE SYSTEM SHALL let the user copy the manage key and enter it in another browser, and WHEN the key is lost SHALL say so and offer to publish a new copy.

## US5 — Open a copy in the editor (P3)

- **R5.1 (FR-027)** WHEN the visitor presses "Open a copy in the editor", THE SYSTEM SHALL load an identical, unlinked, editable copy, and ask for confirmation first when it would replace unsaved work.

## Cross-cutting — Safety and operations

- **R6.1 (FR-028)** THE SYSTEM SHALL store only the pipe definition, with no results, visitor data or secrets.
- **R6.2 (FR-029)** THE SYSTEM SHALL keep only what the limits need, and no record of who read a feed.
- **R6.3 (FR-030)** WHEN any failure occurs, THE SYSTEM SHALL show a plain-language message with a recovery action, without internal details.
- **R6.4 (FR-031, SC-008)** THE SYSTEM SHALL follow the haunted design language and accessibility rules, with zero automated contrast or labelling violations on the publish area and the share page.
- **R6.5 (SC-002)** FOR every published example pipe, THE SYSTEM SHALL return the same items in the JSON and RSS feeds as a run at the same moment, and the RSS SHALL pass an independent validator.
- **R6.6 (SC-007, SC-009)** IN every tested failure case THE SYSTEM SHALL leave the canvas unchanged, and the demo scene "publish, open the link on a phone, press Run" SHALL take under 30 seconds.
- **R6.7 (assumption)** THE SYSTEM SHALL remove a published pipe nobody has opened for 90 days.
