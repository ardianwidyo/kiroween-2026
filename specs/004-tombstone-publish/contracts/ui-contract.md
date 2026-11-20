# Contract: Publish and Share UI

This extends [002 ui-contract](../../002-haunted-canvas/contracts/ui-contract.md) and the
[003 ui-contract](../../003-seance-medium/contracts/ui-contract.md). It uses the same tokens,
the `Announcer`, the `ConfirmDialog`, the reduced-motion hook and the plain-text helpers.

## Browser storage

| Key | Holds | Notes |
|---|---|---|
| `phantom-pipes:keys:v1` | `{ [id]: { manageKey, publishedAt } }` | Never copied to the draft, an export file, a log or a URL. Every access is in try/catch |
| `phantom-pipes:draft:v1` | The existing draft envelope, plus an optional `published: { id }` | No key. Older drafts have no field and load as "not published" |

## PublishMenu (`src/components/PublishMenu.tsx`)

It sits in the top bar after the file menu and is hidden in the narrow-screen mode. It is a
button that opens a small panel (`role="dialog"`, labelled "Publish").

| Element | `data-testid` | Behaviour |
|---|---|---|
| Publish button (top bar) | `publish-open` | Opens the panel. Disabled, with the reason as its accessible description, while the pipe has local problems or no source |
| Publish action | `publish-submit` | Publishes. Label is "Publish" when the document is not published and "Update" when it is; Update first opens the `ConfirmDialog` ("Replace the published version? The old version will no longer be available.") |
| Publishing indicator | `publish-status` | `role="status"`: "Publishing…" |
| Link rows (page, JSON, RSS) | `publish-link-page`, `publish-link-json`, `publish-link-rss` | Read-only text fields with a Copy button each (`publish-copy-*`); Copy announces "Copied" |
| Manage key | `publish-key` | Shown once after a publish, with a Copy button (`publish-copy-key`) and a note: "Keep this key. It lets you update or unpublish." If storage was blocked: "Your browser could not keep this key, so copy it now." |
| Enter a key | `publish-key-input` | In the "Manage from another browser" section: paste a key for the open published pipe to store it |
| Unpublish | `publish-unpublish` | Opens `ConfirmDialog` ("Lay this pipe to rest? Its three links will stop working."), then unpublishes |
| Outcome message | `publish-message` | Failure and lost-key text, always with an action |

**Messages** (plain text, FR-030):

| Case | Message | Action |
|---|---|---|
| Pipe refused by the service | "The service refused this pipe: " + the first problem | Show the list in the existing Problems region |
| Too large | "This pipe is too heavy to publish. Remove some nodes." | — |
| Rate limited | "Too many publications. Try again in N seconds." | Countdown, then re-enabled |
| Service unreachable | "The service cannot be reached." | Try again |
| Store unavailable | "The crypt is unreachable. Try again in a few minutes." | Try again |
| Key lost (published, no key here) | "This pipe was published from another browser, or its key was lost. You can publish a new copy instead." | Publish a new copy; Enter a key |
| Wrong key entered | "That key does not open this pipe." | Try again |

**Announcements**: "Publishing…", "Published. Three links are ready.", "Updated.", "Laid to
rest." and each failure message.

## Editor store (`src/editor/store.ts`)

```ts
published: { readonly id: string } | null
setPublished: (value: { readonly id: string } | null) => void
```

`replaceDocument` clears it for every origin except `draft`, which restores it from the
envelope. Undo and redo do not touch it.

## SharePage (`src/share/SharePage.tsx`)

It is shown for `/p/{id}` and needs no sign-in and no browser storage.

| Element | `data-testid` | Behaviour |
|---|---|---|
| Header: name (an `h1`) and description | `share-title`, `share-description` | Plain text |
| Run button | `share-run` | Runs through the share endpoint; shows `share-status` ("Running…") then the results |
| "As of" note | `share-age` | "As of N seconds ago", from `ageSeconds` |
| Links | `share-link-json`, `share-link-rss` | Read-only fields with Copy buttons |
| Open a copy | `share-copy` | Link to `/?copy={id}` |
| Read-only note | `share-readonly` | "This page is read-only." |
| Gone | `share-gone` | "This pipe has been laid to rest." plus a link to the home page |
| Unavailable | `share-unavailable` | Friendly message plus Try again |
| Canvas | (existing) | `PipeCanvas` with `viewOnly`; panning and zooming work, nothing can be dragged, connected or deleted |
| Output list | (existing `OutputRegion`) | Plain text; links open on click, in a new tab, web addresses only |

While mounted, the page sets `<meta name="robots" content="noindex">` (published pipes are unlisted).

`TombstoneCard` takes a `readOnly` flag. When set, the Exorcise button is replaced by: "This
page is read-only. Open a copy in the editor to fix it."

**Phone width**: the page uses the existing narrow-screen mode: the graph above, Run and the
output below, no sideways scrolling.

**Announcements**: "Loading the pipe…", "Loaded 'name' with N nodes.", "Running…", "Run
finished: N items", and each error message.

## Copy to the editor (`src/App.tsx`)

On load, `?copy={id}` is read and removed from the URL. The definition is fetched, and the
existing import path is used: when the visitor has work to lose, `ConfirmDialog` is shown
first. The loaded pipe has `published: null`. A failed fetch shows "That pipe has been laid
to rest" as a toast and leaves the editor as it was.
