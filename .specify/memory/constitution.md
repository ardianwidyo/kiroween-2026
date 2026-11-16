# Phantom Pipes Constitution

Phantom Pipes resurrects the spirit of the classic visual "pipes" data-mashup tools
(discontinued in 2015) as a modern, AI-assisted, spooky-themed data pipeline builder.
Category: **Resurrection** — Kiroween 2026.

## Core Principles

### I. Demo-First (NON-NEGOTIABLE)
Every feature must be demonstrable end-to-end in the browser within the 3-minute demo
video. A feature that cannot be shown working is not "done". Prefer one complete,
polished flow over many half-finished ones.

### II. Spec-Driven, Kiro-Native
All features start as a spec (`/speckit.specify` → `/speckit.plan` → `/speckit.tasks`)
and are mirrored into `.kiro/specs/<feature>/` (requirements.md, design.md, tasks.md)
so Kiro can execute them. No "vibe-coded" feature lands without a spec. Steering docs
in `.kiro/steering/` are the single source of truth for product, tech, and structure.

### III. Correctness by Properties
The pipeline engine (operators: fetch, filter, sort, dedupe, map, merge, limit, …)
is pure and deterministic. Every operator has property-based tests (Hypothesis for
Python, fast-check for TypeScript) that state invariants, e.g. "filter never adds
items", "sort is idempotent", "dedupe(dedupe(x)) == dedupe(x)", "limit(n) ≤ n items".

### IV. Haunting but Usable
The spooky theme must enhance function, never hide it: WCAG AA contrast, keyboard
navigation on the node canvas, `prefers-reduced-motion` respected, clear error
messages ("This pipe is cursed: source returned 404") with a recovery action.

### V. Simplicity & Zero-Friction Judging
Judges must be able to open a public URL and use the app with no signup, or with demo
credentials provided only in the private Devpost form. Seed example pipes load on
first visit. Avoid infrastructure the judges cannot reach.

## Hackathon Constraints

- Project created during the Submission Period (Oct 30 – Dec 4, 2026, 2:00 pm PT).
- Public GitHub repo with OSI license (MIT) visible in the About section.
- `/.kiro` directory at repo root, committed, never in `.gitignore`.
- All materials in English. No third-party trademarks, logos, or copyrighted
  music/assets without permission. Refer to the original tool generically
  ("the classic 2007 web pipes mashup tool"), never by its brand logo.
- Third-party APIs/data used only within their terms; prefer open data and RSS.

## Development Workflow & Quality Gates

1. Feature: `/speckit.specify` → `/speckit.clarify` → `/speckit.plan` →
   `/speckit.tasks` → `/speckit.analyze` → `/speckit.implement` → `/speckit.converge`.
2. Mirror the feature to `.kiro/specs/` and let Kiro run tasks; record notable
   Kiro moments in `docs/KIRO_USAGE.md` as they happen (feeds the write-up).
3. Gate before merge: lint + type check + unit tests + property tests green.
4. Every merged feature updates the demo script (`docs/DEMO_SCRIPT.md`) if it changes
   the story.

## Governance

This constitution supersedes ad-hoc decisions. Amendments require updating this file,
the version below, and any affected steering doc in the same commit.

**Version**: 1.0.0 | **Ratified**: 2026-11-16 | **Last Amended**: 2026-11-16
