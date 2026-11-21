# Contract: Public Feeds

`GET /p/{id}.json` and `GET /p/{id}.rss`. They are public: no sign-in, no cookies, and open
to any origin (`Access-Control-Allow-Origin: *`). Limit: **60/minute** per client.

An id that does not match `^[a-z2-7]{12}$` is treated exactly like an unknown id.

Both feeds are produced from the same shared snapshot (research R4), so for one pipe they
always carry the same items, at most 5 minutes old, and many readers share one run.

## Statuses

| Status | When | Body |
|---|---|---|
| 200 | The pipe ran and at least one source worked, or the pipe has no sources to fail | The feed |
| 404 | Unknown, unpublished, expired or malformed id (one identical answer) | An error body, never a feed |
| 429 | Limit reached | An error body with `retryAfterSeconds` |
| 503 | **Every** source failed (the pipe has at least one source), or the store cannot be reached | An error body with `Retry-After: 120` |

A feed reader keeps its old items when it sees a non-200 answer, so 503 is used when nothing
could be fetched, instead of a feed that only looks empty.

## Headers

| Answer | Headers |
|---|---|
| 200 | `Cache-Control: public, max-age=60`; `Content-Type` as below; `Access-Control-Allow-Origin: *`; `X-Robots-Tag: noindex` |
| 404, 429, 503 | `Cache-Control: no-store`; `Access-Control-Allow-Origin: *`; `X-Robots-Tag: noindex` |

## JSON feed (`application/json; charset=utf-8`)

```json
{
  "pipe": {
    "id": "a2b3c4d5e6f7",
    "name": "AI Tech News",
    "description": "The ten newest AI stories from Hacker News and arXiv.",
    "url": "https://example.org/p/a2b3c4d5e6f7"
  },
  "producedAt": "2026-11-19T10:00:00Z",
  "itemCount": 10,
  "truncated": false,
  "items": [
    {
      "title": "…",
      "link": "https://…",
      "published": "2026-11-19T09:12:00Z",
      "summary": "…",
      "extra": {}
    }
  ],
  "failedSources": [
    { "nodeId": "hn", "label": "Hacker News", "message": "Source 'Hacker News' returned 404 Not Found" }
  ]
}
```

| Field | Rules |
|---|---|
| `items` | The engine's item JSON, in the pipe's output order, at most 100. A `link` that is not an `http` or `https` address (for example `javascript:` or `data:`) is served as `null` |
| `itemCount` | `items.length` |
| `truncated` | `true` when the output had more than 100 items and was cut |
| `failedSources` | One entry per source node that reported an error; `[]` when none. Messages are the engine's plain-language messages |
| `producedAt` | When the shared snapshot was made, not the time of the request |

Item strings are data: the feed never contains markup that was not in the source, and
clients must treat them as text.

## RSS feed (`application/rss+xml; charset=utf-8`)

RSS 2.0.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>AI Tech News</title>
    <link>https://example.org/p/a2b3c4d5e6f7</link>
    <description>The ten newest AI stories from Hacker News and arXiv.</description>
    <lastBuildDate>Wed, 19 Nov 2026 10:00:00 +0000</lastBuildDate>
    <generator>Phantom Pipes</generator>
    <item>
      <title>…</title>
      <link>https://…</link>
      <description>…</description>
      <pubDate>Wed, 19 Nov 2026 09:12:00 +0000</pubDate>
      <guid isPermaLink="false">…40 hex characters…</guid>
    </item>
  </channel>
</rss>
```

| Element | Rules |
|---|---|
| `title`, `description` | From the pipe; a missing item title becomes "(untitled)" |
| `link` (channel) | The share page |
| `link` (item) | Present only when the item link is an `http` or `https` address; otherwise left out |
| `pubDate` | RFC 822 from the item's published date; left out when the item has none |
| `guid` | `isPermaLink="false"`; SHA-1 of the item link and title, so it is stable across runs |
| Text | Escaped by the XML writer; characters that XML 1.0 forbids are removed first |
| Failed sources | Not shown: the RSS carries items only (spec US2/AC3) |

An empty output gives a valid channel with no `item` elements.

## Error body (404, 429, 503)

For both feeds, a small JSON body (`application/json`) so that a person who opens the link
in a browser sees a plain sentence:

```json
{ "error": { "code": "pipe_gone", "message": "This pipe has been laid to rest." } }
```

| `code` | Status | Message |
|---|---|---|
| `pipe_gone` | 404 | "This pipe has been laid to rest." |
| `rate_limited` | 429 | "Too many requests. Wait a moment and try again." (plus `retryAfterSeconds`) |
| `feed_unavailable` | 503 | "Every source of this pipe failed just now. Try again in a few minutes." |
| `store_unavailable` | 503 | "The crypt is unreachable. Try again in a few minutes." |
