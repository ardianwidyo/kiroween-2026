import { forwardRef } from 'react';
import { useEditorStore } from '../../editor/store';
import type { PipeNode } from '../../pipe/schema';

export interface ConnectionsSectionProps {
  readonly node: PipeNode;
}

export const ConnectionsSection = forwardRef<HTMLDivElement, ConnectionsSectionProps>(
  function ConnectionsSection({ node }, ref) {
    const pipe = useEditorStore((s) => s.pipe);
    const removeEdge = useEditorStore((s) => s.removeEdge);
    const reorderMergeInputs = useEditorStore((s) => s.reorderMergeInputs);

    const incoming = pipe.edges.filter((e) => e.to === node.id).map((e) => e.from);
    const outgoing = pipe.edges.filter((e) => e.from === node.id).map((e) => e.to);

    const labelOf = (id: string): string => {
      const found = pipe.nodes.find((n) => n.id === id);
      return found?.label?.trim() || id;
    };

    const moveMergeInput = (idx: number, dir: -1 | 1) => {
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= incoming.length) return;
      const next = [...incoming];
      const tmp = next[idx]!;
      next[idx] = next[targetIdx]!;
      next[targetIdx] = tmp;
      reorderMergeInputs(node.id, next);
    };

    return (
      <div
        ref={ref}
        tabIndex={-1}
        aria-label="Connections"
        className="space-y-2 border-t border-raised pt-3"
      >
        <h3 className="text-xs font-semibold text-mist uppercase tracking-wider">Connections</h3>

        <div className="space-y-1">
          <div className="text-[11px] text-mist font-semibold">Inputs ({incoming.length})</div>
          {incoming.length === 0 ? (
            <p className="text-xs text-mist">None</p>
          ) : (
            <ul className="space-y-1">
              {incoming.map((fromId, idx) => {
                const fromLabel = labelOf(fromId);
                return (
                  <li
                    key={fromId}
                    className="flex items-center justify-between gap-2 bg-raised rounded px-2 py-1 text-xs"
                  >
                    <span className="truncate text-bone">{fromLabel}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {node.type === 'merge' && (
                        <>
                          <button
                            type="button"
                            aria-label={`Move ${fromLabel} up`}
                            disabled={idx === 0}
                            onClick={() => moveMergeInput(idx, -1)}
                            className="px-1 text-mist hover:text-bone disabled:opacity-40"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${fromLabel} down`}
                            disabled={idx === incoming.length - 1}
                            onClick={() => moveMergeInput(idx, 1)}
                            className="px-1 text-mist hover:text-bone disabled:opacity-40"
                          >
                            ↓
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label={`Disconnect ${fromLabel}`}
                        onClick={() => removeEdge(fromId, node.id)}
                        className="px-1 text-bloodText hover:underline"
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-mist font-semibold">Outputs ({outgoing.length})</div>
          {outgoing.length === 0 ? (
            <p className="text-xs text-mist">None</p>
          ) : (
            <ul className="space-y-1">
              {outgoing.map((toId) => {
                const toLabel = labelOf(toId);
                return (
                  <li
                    key={toId}
                    className="flex items-center justify-between gap-2 bg-raised rounded px-2 py-1 text-xs"
                  >
                    <span className="truncate text-bone">{toLabel}</span>
                    <button
                      type="button"
                      aria-label={`Disconnect ${toLabel}`}
                      onClick={() => removeEdge(node.id, toId)}
                      className="px-1 text-bloodText hover:underline"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  },
);
