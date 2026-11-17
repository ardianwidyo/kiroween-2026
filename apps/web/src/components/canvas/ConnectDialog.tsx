import { useEffect, useMemo, useRef, useState } from 'react';
import { focusNodeElement } from '../../editor/keyboard';
import { autoLayout } from '../../editor/layout';
import { canConnect } from '../../editor/ops';
import { useEditorStore } from '../../editor/store';
import { CATALOG } from '../../pipe/catalog';

export interface ConnectDialogProps {
  readonly sourceNodeId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function ConnectDialog({ sourceNodeId, open, onClose }: ConnectDialogProps) {
  const pipe = useEditorStore((s) => s.pipe);
  const layout = useEditorStore((s) => s.layout);
  const addEdge = useEditorStore((s) => s.addEdge);
  const listboxRef = useRef<HTMLUListElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const allowedTargets = useMemo(() => {
    if (!open || !sourceNodeId) return [];
    const computed = autoLayout(pipe, layout);
    const doc = { pipe, layout: computed };
    return pipe.nodes.filter((n) => canConnect(doc, sourceNodeId, n.id).ok);
  }, [open, sourceNodeId, pipe, layout]);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      listboxRef.current?.focus();
    }
  }, [open, sourceNodeId]);

  if (!open || !sourceNodeId) return null;

  const closeAndRestoreFocus = () => {
    const id = sourceNodeId;
    onClose();
    focusNodeElement(id);
  };

  const selectTarget = (targetId: string) => {
    addEdge(sourceNodeId, targetId);
    closeAndRestoreFocus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAndRestoreFocus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (allowedTargets.length > 0) {
        setActiveIndex((i) => (i + 1) % allowedTargets.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (allowedTargets.length > 0) {
        setActiveIndex((i) => (i - 1 + allowedTargets.length) % allowedTargets.length);
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const target = allowedTargets[activeIndex];
      if (target) {
        selectTarget(target.id);
      } else {
        closeAndRestoreFocus();
      }
    }
  };

  return (
    <div
      data-testid="connect-dialog"
      className="absolute top-12 left-1/2 -translate-x-1/2 z-40 w-72 rounded-md bg-surface border border-pumpkin p-3 shadow-pumpkin text-bone"
    >
      <div className="flex items-center justify-between mb-2">
        <span id="connect-listbox-label" className="text-xs font-semibold text-bone">
          Connect to…
        </span>
        <button
          type="button"
          onClick={closeAndRestoreFocus}
          aria-label="Close connect menu"
          className="text-xs text-mist hover:text-bone px-1"
        >
          Esc
        </button>
      </div>

      <ul
        ref={listboxRef}
        role="listbox"
        aria-labelledby="connect-listbox-label"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="space-y-1 max-h-48 overflow-y-auto"
      >
        {allowedTargets.length === 0 ? (
          <li
            role="option"
            aria-selected={false}
            aria-disabled={true}
            className="text-xs text-mist px-2 py-1"
          >
            No valid target nodes available
          </li>
        ) : (
          allowedTargets.map((target, idx) => {
            const name = target.label?.trim() || target.id;
            const typeTitle = CATALOG[target.type].title;
            const isSelected = idx === activeIndex;
            return (
              <li
                key={target.id}
                role="option"
                aria-selected={isSelected}
                onClick={() => selectTarget(target.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectTarget(target.id);
                  }
                }}
                className={`cursor-pointer rounded px-2 py-1.5 text-xs flex items-center justify-between ${
                  isSelected
                    ? 'bg-raised border border-pumpkin text-bone'
                    : 'bg-raised/60 text-mist hover:text-bone'
                }`}
              >
                <span className="font-semibold text-bone truncate">{name}</span>
                <span className="text-[11px] text-mist ml-2 shrink-0">{typeTitle}</span>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
