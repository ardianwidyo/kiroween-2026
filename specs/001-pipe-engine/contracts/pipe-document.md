# Contract: Pipe Document

The normative form of this contract is `packages/pipe-schema/pipe.schema.json`
(JSON Schema 2020-12), which is authored during implementation from this document and
[data-model.md](../data-model.md). If the two disagree, the schema wins, and this file
must be updated in the same commit.

## Schema conventions

- `$id`: `https://phantom-pipes.dev/schema/pipe/v1.json`. This is an identifier only;
  it is not fetched.
- Top level: `additionalProperties: false`.
- Node: `oneOf`, discriminated on `type`. Each branch fixes its `config` shape with
  `additionalProperties: false`.
- Every property has a `description`, written so that an LLM can produce valid
  pipes from the schema alone (needed by the `seance-medium` feature).
- Rules that cannot be expressed in JSON Schema (cycles, arity, a single output, regex
  compiles, `from` ≤ `to`) are enforced by `engine/validate.py`, and reported with the
  codes in [data-model.md § Validation Issue](../data-model.md#validation-issue-pre-run).

## Example (abridged: *Graveyard Shift AI News*)

```json
{
  "schemaVersion": 1,
  "id": "graveyard-shift-ai-news",
  "name": "Graveyard Shift AI News",
  "description": "Whispers of AI from the night-shift tech crypts.",
  "example": true,
  "nodes": [
    { "id": "hn",     "type": "source.feed", "label": "Hacker News",
      "config": { "url": "https://hnrss.org/frontpage" } },
    { "id": "arxiv",  "type": "source.feed", "label": "arXiv cs.AI",
      "config": { "url": "https://rss.arxiv.org/atom/cs.AI" } },
    { "id": "merge",  "type": "merge",  "config": {} },
    { "id": "ai",     "type": "filter", "label": "Mentions AI",
      "config": { "field": "title", "op": "regex", "value": "\\b(AI|LLM|agents?)\\b" } },
    { "id": "unique", "type": "dedupe", "config": { "field": "link" } },
    { "id": "newest", "type": "sort",   "config": { "field": "published", "direction": "desc" } },
    { "id": "top10",  "type": "limit",  "config": { "count": 10 } },
    { "id": "out",    "type": "output", "config": {} }
  ],
  "edges": [
    { "from": "hn", "to": "merge" }, { "from": "arxiv", "to": "merge" },
    { "from": "merge", "to": "ai" }, { "from": "ai", "to": "unique" },
    { "from": "unique", "to": "newest" }, { "from": "newest", "to": "top10" },
    { "from": "top10", "to": "out" }
  ]
}
```

## Compatibility

- `schemaVersion` is bumped for any breaking change.
- The engine rejects versions it does not know, with a `schema` issue.
- Adding a new node type is a non-breaking change, so it does not bump the version.
