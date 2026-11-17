# Phantom Pipes Web Assets & Licenses (FR-032)

All fonts, icons, and graphical effects in `apps/web` use open licenses (SIL Open Font License 1.1, MIT) or are original work authored for this project. No third-party trademarks (including Yahoo!) are used.

| Asset | Source / Package | License | Usage |
|---|---|---|---|
| **Cinzel** (weights 600, 700) | `@fontsource/cinzel` | SIL Open Font License 1.1 (OFL-1.1) | Display headings (`--font-display`) |
| **Inter** (weights 400, 600) | `@fontsource/inter` | SIL Open Font License 1.1 (OFL-1.1) | Body & form controls (`--font-sans`) |
| **FogOverlay** (`feTurbulence` SVG filter) | `src/components/canvas/FogOverlay.tsx` | MIT (own work) | Canvas fog overlay when `phase === "running"` |
| **EctoplasmEdge** (SVG `<path>` bezier edge) | `src/components/canvas/EctoplasmEdge.tsx` | MIT (own work) | Flowing edge path between nodes |
| **Tombstone silhouette & crack** (CSS `clip-path`) | `src/theme/effects.css` | MIT (own work) | Cursed node card treatment |
| **Node kind glyphs & candle indicator** | Unicode glyphs (`🕸️`, `⚗️`, `⚰️`, `🕯️`) | Unicode Standard | Decorative `aria-hidden="true"` icons paired with text labels |
