---
inclusion: fileMatch
fileMatchPattern: "apps/web/**/*.{ts,tsx,css}"
---

# Haunted Design System

Spooky elements must carry meaning (Costume-Contest-level polish helps the Design score).

| Element | Meaning |
|---|---|
| Ghostly materialize animation (opacity + blur, 400ms) | Node created by AI |
| Green ectoplasm glow on edges | Data is flowing / node ran successfully |
| Drifting fog overlay | Loading / pipeline running |
| Cracked tombstone card + "Exorcise" button | Error with a one-click fix |
| Candle flicker on the run button | Unsaved changes |

Tokens (define in `apps/web/src/theme/tokens.ts`):
- Background `#0B0A10` (crypt), surface `#16131F`, ectoplasm `#7CFFB2`,
  pumpkin `#FF8A3D`, bone `#EDE6D6`, blood `#E5484D`.
- Display font: a free OFL-licensed gothic/serif font (e.g. from Google Fonts);
  body font: Inter. Never use a font or asset without a permissive license.
- All motion ≤ 600ms and disabled under `prefers-reduced-motion`.
- Text contrast ≥ 4.5:1 against its background.
