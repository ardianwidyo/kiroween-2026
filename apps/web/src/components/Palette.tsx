import { CATALOG, NODE_TYPES, type NodeCatalogEntry } from '../pipe/catalog';
import type { NodeType } from '../pipe/schema';
import { useEditorStore } from '../editor/store';
import { autoLayout } from '../editor/layout';

export const DND_MIME = 'application/x-phantom-pipe-node';

const GROUPS: { readonly label: string; readonly kind: NodeCatalogEntry['kind'] }[] = [
  { label: 'Sources', kind: 'source' },
  { label: 'Operators', kind: 'operator' },
  { label: 'Output', kind: 'output' },
];

const FOCUS_RETRY_FRAMES = 30;

/**
 * React Flow keeps a new node hidden until it has measured it, and focus() on a hidden
 * element does nothing. Retry until the card really holds focus.
 */
function focusNodeWhenMounted(id: string, framesLeft = FOCUS_RETRY_FRAMES): void {
  const el = document.querySelector<HTMLElement>(`[data-testid="pipe-node-card-${id}"]`);
  el?.focus();
  if (el && document.activeElement === el) return;
  if (framesLeft > 0) requestAnimationFrame(() => focusNodeWhenMounted(id, framesLeft - 1));
}

export function Palette() {
  const addNode = useEditorStore((s) => s.addNode);

  const handleActivate = (nodeType: NodeType) => {
    const state = useEditorStore.getState();
    const computed = autoLayout(state.pipe, state.layout);
    let nextPos = { x: 240, y: 180 };

    if (state.selection?.kind === 'node') {
      const selPos = computed[state.selection.id];
      if (selPos) {
        nextPos = { x: selPos.x + 260, y: selPos.y };
      }
    } else if (state.pipe.nodes.length > 0) {
      const count = state.pipe.nodes.length;
      nextPos = { x: 120 + (count % 4) * 250, y: 120 + Math.floor(count / 4) * 130 };
    }

    const newId = addNode(nodeType, nextPos);
    if (newId) focusNodeWhenMounted(newId);
  };

  return (
    <aside
      aria-label="Summoning circle"
      className="w-60 bg-surface border-r border-raised p-3 overflow-y-auto space-y-4 shrink-0"
    >
      <h2 className="font-display text-sm font-bold text-bone">Summoning Circle</h2>

      {GROUPS.map((group) => {
        const entries = NODE_TYPES.map((t) => CATALOG[t]).filter((e) => e.kind === group.kind);

        return (
          <div key={group.kind} className="space-y-1.5">
            <h3 className="text-xs font-semibold text-mist uppercase tracking-wider">
              {group.label}
            </h3>
            <div className="space-y-1.5">
              {entries.map((entry) => (
                <button
                  key={entry.type}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DND_MIME, entry.type);
                    e.dataTransfer.setData('text/plain', entry.type);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => handleActivate(entry.type)}
                  className="w-full text-left rounded bg-raised border border-mist/30 hover:border-ectoplasm px-2.5 py-2 transition-colors block"
                >
                  <div className="text-xs font-semibold text-bone">{entry.title}</div>
                  <div className="text-[11px] text-mist leading-snug">{entry.blurb}</div>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
