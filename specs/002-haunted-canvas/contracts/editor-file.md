# Contract: Editor File (local draft and export)

The editor saves the local draft in `localStorage` and exports files in the same
format. The pipe stays exactly in the shared format (FR-013). The layout and editor
settings sit next to it, because the pipe schema does not allow extra properties
(research R10).

## Shape (format version 1)

```json
{
  "format": "phantom-pipes.editor/v1",
  "savedAt": "2026-11-17T09:30:00.000Z",
  "pipe": { "schemaVersion": 1, "id": "graveyard-shift-ai-news", "name": "…", "nodes": [], "edges": [] },
  "layout": { "hn": { "x": 0, "y": 0 }, "arxiv": { "x": 0, "y": 160 } },
  "settings": { "livePreview": true }
}
```

| Field | Rule |
|---|---|
| `format` | Exactly `"phantom-pipes.editor/v1"` |
| `savedAt` | ISO 8601 date-time. Shown as "Restored draft from …" |
| `pipe` | MUST pass `pipe.schema.json`. Graph-rule problems (cycles, arity) are allowed, because a half-built pipe is a valid draft. They are shown as problems after loading |
| `layout` | An object of `{x, y}` with finite numbers. Keys that are not node ids are dropped. Missing nodes get an automatic position |
| `settings` | Optional. Unknown keys are ignored |

## Storage

- `localStorage` key: `phantom-pipes:draft:v1`.
- Written 500 ms after the last committed change. Writing is skipped while nothing
  has changed since load.
- Every read and write is wrapped in try/catch. If storage is unavailable (private
  mode, quota), a one-time notice says "Your changes won't survive a reload in this
  browser", and the editor keeps working.

## Export / import

- Export file name: `<pipe.id>.pipe.json`. Content: the envelope, pretty-printed with
  2-space indent.
- Import accepts:
  1. an envelope as above; or
  2. a **plain pipe document**. It gets `layout = {}` (automatic layout) and the
     default settings.
- Import size cap: 256 KB, the same as the service body limit. A larger file is
  refused before parsing.
- Import and restore follow the same steps:
  1. `JSON.parse`;
  2. detect envelope or plain pipe;
  3. run Ajv on `pipe`;
  4. clean the layout.

  If any step fails, a message names the reason (for example "Not a pipe file: node
  'x' has an unknown type 'scrape'"). The canvas is not changed. On restore, the
  editor falls back to the first example.

## Versioning

A future layout change bumps the format to `phantom-pipes.editor/v2`, together with an
explicit upgrade function. Unknown `format` values are refused with "This file is
from a newer Phantom Pipes".
