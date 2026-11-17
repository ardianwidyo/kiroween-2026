# Contract: Editor UI surface

The stable, testable surface of the editor. E2E tests, the a11y audit, and the later
`seance-medium` feature (which adds nodes to this canvas) rely on these names and
behaviours. Locate elements by **role and accessible name** first. `data-testid` is
used only where no role fits.

## Regions

| Region | Role / name | Contents |
|---|---|---|
| Top bar | `banner` | Pipe name (editable), example picker, New, Import, Export, Live preview toggle, Run |
| Palette | `complementary` "Summoning circle" | Groups "Sources", "Operators", "Output". Each node type is a `button` named after its catalog title, and is also draggable |
| Canvas | `application` "Pipe canvas" | Nodes are `group` elements named per FR-034. React Flow's controls (zoom, fit view) and a "Tidy up" button |
| Side panel | `complementary` "Node settings" | Shown when a node is selected. Has the label, the id, the fields (`form`), "Connections", and "Preview" |
| Results | `region` "Output" | Total count plus the item list. A bottom sheet on narrow screens |
| Problems | `region` "Problems" | Shown when there is at least one problem. Each problem is a `button` that selects its node |
| Announcer | `status` (aria-live polite), visually hidden | Run phase changes and results |

## Node card

- Accessible name: `"{label or id} — {type title}, {display status}, {count} items"`.
  The count part is left out when there is no result.
- Visible: an icon, the label, a status badge (text), the count, and a "truncated"
  marker.
- Handles: input on the left and output on the right. A source has no input handle,
  and the output node has no output handle.
- Display status values and their effects are listed in
  [../data-model.md#node-display-status-derived](../data-model.md#node-display-status-derived).

## Effects → meaning (FR-029; each effect is used for this meaning and nothing else)

| Effect | Shown when | Text equivalent (FR-030) | Reduced motion |
|---|---|---|---|
| Ectoplasm glow on edge/node | Edge is flowing / node is `alive` or `partial` | Badge "✓ {count}" | Solid glow, no animation |
| Fog over canvas | `phase = running` | Run button reads "Summoning…", announcer says "Running pipe" | Static tint |
| Cracked tombstone card + **Exorcise** button | Node is `cursed` (or a service problem on that node) | Error message text, "Cursed" badge | Static crack |
| Candle flicker on Run | Result is stale, or there is no result and the pipe is not empty | Run button `aria-description` "Changes not yet previewed" | Static flame |

All motion lasts 600 ms or less per cycle and is disabled under
`prefers-reduced-motion: reduce`.

## Keyboard map

| Key | Scope | Action |
|---|---|---|
| Tab / Shift+Tab | global | Move between regions and controls |
| Enter / Space | palette item | Add the node and focus it |
| ← / → | focused node | Focus the upstream / downstream neighbour |
| ↑ / ↓ | focused node | Focus the previous / next sibling in the same rank |
| Shift + arrows | focused node | Move the node by 20 px |
| Enter | focused node | Open the side panel and focus its first field |
| C | focused node | Open the "Connect to…" listbox of allowed targets |
| Delete / Backspace | focused node or edge | Remove it |
| Ctrl/⌘ + D | focused node | Duplicate it |
| Ctrl/⌘ + Z / Ctrl/⌘ + Shift + Z | global (not inside text inputs) | Undo / redo |
| Ctrl/⌘ + Enter | global | Run |
| Esc | panel / listbox | Close and return focus to the node |

## Extension point for `seance-medium`

`editorStore.replaceDocument(doc, { origin: "seance" })` loads a pipe with an origin
tag. Nodes loaded with `origin: "seance"` get the `materialize` class (opacity + blur,
400 ms, static under reduced motion). This feature defines the hook and the token.
The séance feature calls it.
