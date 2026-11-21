# Demo video script (target 2:45, hard limit 3:00)

No copyrighted music (use a royalty-free track you have rights to, or none).
No third-party logos. English voice-over or English subtitles.

| Time | Scene | Voice-over |
|---|---|---|
| 0:00–0:15 | Black screen → tombstone "Visual pipes, 2007–2015" | "Non-coders lost their favorite way to remix the web. Tonight, we bring it back." |
| 0:15–0:30 | Problem: a shop owner juggling 5 tabs of news/prices | Who it's for and why it matters. |
| 0:30–1:15 | Séance prompt → nodes materialize → live previews → publish | The full end-to-end flow, no cuts. |
| 1:15–1:45 | Edit a node, break a source → cracked tombstone → "Exorcise" fix | Usability + design that carries meaning. |
| 1:45–2:30 | Kiro: specs, steering, hooks firing, PBT catching a bug, MCP | Technological Implementation. |
| 2:30–2:45 | Shared tombstone URL opened on phone; call to action | Impact + memorable close. |

## Engine slice (feature `001-pipe-engine`): about 30 seconds, from `/api/docs`

Use this before the canvas exists, and as a fallback clip for the "Kiro: PBT" scene.

1. Open `/api/docs`, run `POST /api/pipes/run` with `{"pipeId": "graveyard-shift-ai-news"}`.
   Show `output` (at most 10 items, newest first, unique links) and the per-node `preview`
   of each step.
2. Copy the pipe with `GET /api/pipes/graveyard-shift-ai-news`, change the `hn` source URL
   to `https://hnrss.org/does-not-exist-404`, and run it inline with `{"pipe": …}`.
3. Show the cursed node: `nodes.hn.status = "error"`, the message
   "Source 'Hacker News' returned 404 Not Found", and its hint. The run still returns 200,
   `nodes.merge.upstreamErrors = ["hn"]`, and the output still has the arXiv items.
4. Optional: `POST /api/pipes/validate` with a cycle to show the pre-run error that names
   the nodes in the loop.

## Canvas slice (feature `002-haunted-canvas`): scenes 0:30–1:45

1. **Open example (0:30–0:45)**: Open the web app at `http://localhost:5173`. "Graveyard Shift AI News" loads on the haunted canvas with 8 nodes. Click **Run** — fog rolls across the canvas while summoning, then each node lights up with its `✓ {count}` badge, ectoplasm flows along active edges, and up to 10 items appear in the **Output** region.
2. **Edit & live preview (0:45–1:15)**: Select the **Top 10** (`limit`) node to inspect its 5-item node preview in the **Node settings** side panel. Change **Count** from `10` to `3` — the candle on **Run** flickers ("Changes not yet previewed") and after 600 ms of idle time, **Live preview** automatically re-runs the pipe and updates the output to 3 items.
3. **Break a source → Cursed Tombstone → Exorcise (1:15–1:45)**: Select the **Hacker News** (`hn`) source node and change its URL to a broken endpoint (`https://hnrss.org/does-not-exist-404`). When the run completes, `hn` transforms into a cracked **Tombstone** card showing the 404 reason and hint, while the `arXiv` branch continues to flow (`partial` merge) so output items still arrive. Click **Exorcise** on the tombstone card — focus jumps directly to the offending **Url** field in the side panel with its hint displayed.

## Séance slice (feature `003-seance-medium`): scene 0:30–1:15

1. **Summon (0:30–0:50)**: In the séance box choose the first example chip ("Merge tech news from Hacker News and arXiv AI…") or type the same request, then press **Summon** (Ctrl/Cmd+Enter works too). A "Summoning…" indicator shows while the canvas stays put.
2. **Materialize (0:50–1:05)**: The nodes fade onto the canvas — two sources, merge, filter, dedupe, sort, limit, output — each source tagged **from the catalog**, and the caption shows the pipe's name and description. The pipe runs by itself, so every node lights up with its item count.
3. **Possess (1:05–1:15)**: Change the filter word and watch the preview update. Press Ctrl+Z to show that the whole summon is one undo step.

**If the medium is resting or unreachable** (daily cap reached, or Bedrock fails mid-take): the example chips still work. They summon a pre-checked **saved answer**, labelled "Saved answer". Say so on camera instead of retrying. Typed requests show "The medium is away tonight…" with a pointer to the examples.

**Before recording**: run `uv run pytest -m live apps/api/tests/live/test_catalog_reachable.py` to confirm every catalog feed still answers, and do one full summon to warm the cache.

## Tombstone slice (feature `004-tombstone-publish`): the closing scene, about 30 seconds

1. **Publish (0:00–0:10)**: With a pipe on the canvas (the séance one works well), press **Publish**, then **Publish** again. Three links appear with the manage key; say "no account, just a key". Press **Copy** on the page link.
2. **Open the tombstone (0:10–0:20)**: Open the page link on a phone (or a narrow window). The graph is there, read-only, with a **Run** button. Say "anyone with the link sees it, nobody can edit it".
3. **Run (0:20–0:30)**: Press **Run** on the phone: statuses light up and the items appear, with "As of N seconds ago". Show the JSON or RSS link in a reader if there is time.

**Optional beat**: press **Unpublish** and reload the phone: "This pipe has been laid to rest."

**If the database is down** (the crypt is unreachable): say so on camera. Publishing shows "The crypt is unreachable. Try again in a few minutes." and the editor, Run and the séance keep working. Open a share link that was published earlier from a second tab only if the database came back.

**Before recording**: start the API with the built web app (`PHANTOM_WEB_DIST`) so `/p/{id}` works on the phone, set `PHANTOM_PUBLIC_URL` to the address the phone can reach, publish once and open the link to warm the snapshot.
