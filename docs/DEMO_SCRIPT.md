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
