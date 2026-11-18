# Contract: Séance UI

This extends [002 ui-contract](../../002-haunted-canvas/contracts/ui-contract.md). It
uses the same tokens, the `Announcer`, the `ConfirmDialog`, and the reduced-motion
hook.

## SeanceBox (`src/components/SeanceBox.tsx`)

The box sits in the TopBar area above the canvas and is hidden in the narrow-screen
view-only mode. It is a `<form role="search" aria-label="Séance">`.

| Element | `data-testid` | Behaviour |
|---|---|---|
| Prompt `<textarea>` (labelled "Describe the pipe you want") | `seance-input` | `maxLength` 1000. Ctrl/Cmd+Enter submits. Disabled while summoning. |
| Character counter | `seance-counter` | Shown at 800 characters or more ("187 characters left"); `aria-live="polite"`. |
| Example chips (`<button>`) | `seance-example-<id>` | Fill the prompt and remember `exampleId`. They do not summon (FR-004). |
| Summon button | `seance-summon` | Disabled when the trimmed prompt is empty, while summoning, or when the medium is unavailable and the prompt is not an unchanged example. |
| Cancel button | `seance-cancel` | Visible only while summoning (FR-005). |
| Summoning indicator | `seance-status` | `role="status"`: "Summoning…". It uses the fog token, with a static variant under reduced motion. |
| Outcome message | `seance-message` | Decline, failure and unavailable text, always with an action ("Try again", "Use an example", "Wait 40 s"). |
| Pipe caption | `seance-caption` | Name and description of the placed pipe, plus a "Saved answer" tag when `savedAnswer` is true, plus `leftOut` notes. |

**Messages** (plain text, FR-025, FR-028):

| Case | Message | Action |
|---|---|---|
| Declined | The server's `reason` | Edit request |
| Checks failed | "The spirits could not agree on a pipe. Try naming the feeds and steps more plainly." | Try again |
| Timeout | "The medium fell silent. Try again." | Try again |
| Provider error | "The medium lost the connection to the other side." | Try again |
| Rate limited | "Too many séances. Try again in N seconds." | Countdown, then re-enable |
| Unavailable (`not_configured`) | "The medium is away tonight. The example séances still work." | Example chips |
| Unavailable (`resting`) | "The medium is resting until tomorrow. The example séances still work." | Example chips |
| Unavailable (`unreachable`) | "The medium lost its way to the other side. The example séances still work." | Example chips |
| Offline | "The service cannot be reached." | Try again |

## Store action: `summonDocument` (`src/editor/store.ts`)

```ts
summonDocument: (doc: { pipe: Pipe }) => void
```

- It sets `pipe` and `layout: {}`, `selection: null`, `lastOrigin: 'seance'`,
  `materializeToken + 1`, `revision + 1`, `previewRevision + 1`, and
  `dirtySinceLoad: true`.
- It **never** clears the temporal history. One `undo()` restores the previous
  `{pipe, layout}` exactly (FR-019), and `redo()` re-applies the summon.
- Preconditions: the `pipe` has passed local Ajv plus `checks.ts`. A pipe that fails
  them is dropped, a "cursed" toast is shown, and the event is logged to the console as
  a server-contract violation.

## Orchestration: `useSummon` (`src/medium/useSummon.ts`)

1. On submit, call `summon()` with a new `summonId` and `AbortController`.
2. On a `pipe` result for the current `summonId`:
   - if `selectHasWorkToLose` is true, open `ConfirmDialog` ("Replace your pipe with
     the summoned one?"); if the user declines, discard the result;
   - call `useRunStore.reset()`, then `summonDocument`, then set the catalog marks
     from `sources`;
   - announce: "Summoned '<name>' with N nodes.";
   - if live preview is off, call the runner once.
3. On cancel or a stale `summonId`, ignore the result. Nothing changes.

## Canvas badge

`PipeNode` shows a small "from the catalog" tag, with the text visible rather than an
icon alone, when the node id is in `catalogNodes`. Its accessible name gets ", address
chosen by the medium from the catalog". The side panel URL field shows the same note.

## Announcements (FR-016, FR-030)

| Event | Announcement |
|---|---|
| Summon starts | "Summoning a pipe…" |
| Summon succeeds | "Summoned '<name>' with N nodes." (plus " Saved answer." when `savedAnswer` is true) |
| Decline or failure | The message text |
| Cancel | "Séance cancelled." |
