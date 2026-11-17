import { CATALOG } from '../pipe/catalog';
import type { Pipe } from '../pipe/schema';
import { autoLayout, type Layout } from './layout';
import { useEditorStore } from './store';

export interface KeyboardCallbacks {
  readonly onOpenConnect?: (nodeId: string) => void;
  readonly onOpenPanel?: (nodeId: string) => void;
  readonly onReturnFocusToNode?: (nodeId: string) => void;
}

export function focusNodeElement(nodeId: string): void {
  if (typeof document === 'undefined') return;
  const el = document.querySelector<HTMLElement>(`[data-testid="pipe-node-card-${nodeId}"]`);
  if (el) {
    el.focus();
    return;
  }
  const rfWrapper = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${nodeId}"]`);
  rfWrapper?.focus();
}

export function findUpstreamNeighbour(pipe: Pipe, layout: Layout, nodeId: string): string | null {
  const validIds = new Set(pipe.nodes.map((n) => n.id));
  const incoming = pipe.edges
    .filter((e) => e.to === nodeId && validIds.has(e.from))
    .map((e) => e.from);
  if (incoming.length === 0) return null;

  incoming.sort((a, b) => {
    const ya = layout[a]?.y ?? 0;
    const yb = layout[b]?.y ?? 0;
    if (ya !== yb) return ya - yb;
    return a.localeCompare(b);
  });
  return incoming[0] ?? null;
}

export function findDownstreamNeighbour(pipe: Pipe, layout: Layout, nodeId: string): string | null {
  const validIds = new Set(pipe.nodes.map((n) => n.id));
  const outgoing = pipe.edges
    .filter((e) => e.from === nodeId && validIds.has(e.to))
    .map((e) => e.to);
  if (outgoing.length === 0) return null;

  outgoing.sort((a, b) => {
    const ya = layout[a]?.y ?? 0;
    const yb = layout[b]?.y ?? 0;
    if (ya !== yb) return ya - yb;
    return a.localeCompare(b);
  });
  return outgoing[0] ?? null;
}

export function findRankSibling(
  pipe: Pipe,
  layout: Layout,
  nodeId: string,
  direction: 'prev' | 'next',
): string | null {
  const currentPos = layout[nodeId];
  if (!currentPos) return null;

  const sameRank = pipe.nodes
    .filter((n) => {
      const pos = layout[n.id];
      return pos !== undefined && Math.abs(pos.x - currentPos.x) < 100;
    })
    .sort((a, b) => {
      const ya = layout[a.id]?.y ?? 0;
      const yb = layout[b.id]?.y ?? 0;
      if (ya !== yb) return ya - yb;
      return a.id.localeCompare(b.id);
    });

  const idx = sameRank.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;

  const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
  return sameRank[targetIdx]?.id ?? null;
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function isInteractiveNonNodeControl(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.getAttribute('data-testid')?.startsWith('pipe-node-card-')) {
    return false;
  }
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"]',
    ),
  );
}

export function handleEditorKeyDown(event: KeyboardEvent, callbacks?: KeyboardCallbacks): boolean {
  const store = useEditorStore.getState();
  const selection = store.selection;

  if (event.key === 'Escape') {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest('[role="dialog"], [role="alertdialog"], [role="listbox"]')
    ) {
      return false;
    }
    if (selection?.kind === 'node') {
      event.preventDefault();
      callbacks?.onReturnFocusToNode?.(selection.id);
      focusNodeElement(selection.id);
      return true;
    }
    return false;
  }

  // Undo / redo must do nothing while focus is inside a text input
  if (isTextInputTarget(event.target)) {
    return false;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) {
      store.redo();
    } else {
      store.undo();
    }
    return true;
  }

  // Do not hijack keys when focus is on another interactive control (buttons, dialogs, listboxes)
  if (isInteractiveNonNodeControl(event.target)) {
    return false;
  }

  if (selection?.kind === 'edge') {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      store.removeEdge(selection.from, selection.to);
      store.select(null);
      return true;
    }
    return false;
  }

  if (selection?.kind !== 'node') {
    return false;
  }

  const nodeId = selection.id;
  const computed = autoLayout(store.pipe, store.layout);
  const currentPos = computed[nodeId] ?? { x: 0, y: 0 };

  if (
    event.shiftKey &&
    (event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown')
  ) {
    event.preventDefault();
    const dx = event.key === 'ArrowLeft' ? -20 : event.key === 'ArrowRight' ? 20 : 0;
    const dy = event.key === 'ArrowUp' ? -20 : event.key === 'ArrowDown' ? 20 : 0;
    store.moveNode(nodeId, { x: currentPos.x + dx, y: currentPos.y + dy });
    return true;
  }

  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    const upstream = findUpstreamNeighbour(store.pipe, computed, nodeId);
    if (upstream) {
      store.select({ kind: 'node', id: upstream });
      focusNodeElement(upstream);
    }
    return true;
  }

  if (event.key === 'ArrowRight') {
    event.preventDefault();
    const downstream = findDownstreamNeighbour(store.pipe, computed, nodeId);
    if (downstream) {
      store.select({ kind: 'node', id: downstream });
      focusNodeElement(downstream);
    }
    return true;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    const prev = findRankSibling(store.pipe, computed, nodeId, 'prev');
    if (prev) {
      store.select({ kind: 'node', id: prev });
      focusNodeElement(prev);
    }
    return true;
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const next = findRankSibling(store.pipe, computed, nodeId, 'next');
    if (next) {
      store.select({ kind: 'node', id: next });
      focusNodeElement(next);
    }
    return true;
  }

  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    const node = store.pipe.nodes.find((n) => n.id === nodeId);
    if (node) {
      const firstFieldKey = CATALOG[node.type]?.fields[0]?.key ?? 'label';
      store.requestFieldFocus(nodeId, firstFieldKey);
      callbacks?.onOpenPanel?.(nodeId);
    }
    return true;
  }

  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'c') {
    event.preventDefault();
    callbacks?.onOpenConnect?.(nodeId);
    return true;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
    event.preventDefault();
    const dupId = store.duplicateNode(nodeId);
    if (dupId) {
      requestAnimationFrame(() => focusNodeElement(dupId));
    }
    return true;
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    store.removeNode(nodeId);
    return true;
  }

  return false;
}
