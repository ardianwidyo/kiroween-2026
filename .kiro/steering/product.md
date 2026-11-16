---
inclusion: always
---

# Product: Phantom Pipes

**Pitch (one line):** Raise the classic visual data-mashup pipes from the dead —
describe a feed in plain English, and an AI medium summons a working, editable
pipeline on a haunted node canvas.

## Problem
Since the classic "pipes" mashup tools died (2015), non-programmers who want to
combine, filter, and monitor web data (RSS, public APIs, CSV, open datasets) must
either write code or pay for heavyweight automation SaaS. Small business owners,
researchers, journalists, and community admins still need "show me only X from these
sources, merged and de-duplicated, every morning".

## Audience
- Primary: non-developers who curate information (small business owners, community
  moderators, teachers, researchers, journalists).
- Secondary: developers who want a quick, shareable data prototype.

## Core experience (the demo story)
1. **Séance prompt** — user types: "Merge tech news from these 3 RSS feeds, keep only
   items mentioning AI, remove duplicates, newest first, top 10."
2. **Summoning** — AI generates a pipeline graph (nodes appear as ghosts that
   materialize onto the canvas).
3. **Possession** — user tweaks nodes directly (drag, connect, edit parameters);
   live preview updates per node.
4. **Resurrection output** — the pipe publishes as a JSON/RSS endpoint and a
   shareable read-only page ("tombstone URL").
5. **Haunting (scheduled)** — optional: run on a schedule and notify on new items.

## What "done" looks like for judging
- Public URL, no signup needed, 3+ seeded example pipes.
- End-to-end flow above works in under 60 seconds on camera.
- Spooky design that serves function (glow = active node, fog = loading,
  cracked tombstone = error with a fix button).

## Non-goals (cut ruthlessly)
- User accounts, teams, billing.
- Arbitrary code execution nodes.
- Mobile-first editing (view-only on mobile is fine).
