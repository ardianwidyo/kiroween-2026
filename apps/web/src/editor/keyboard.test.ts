import { beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import type { Pipe } from '../pipe/schema';
import { autoLayout } from './layout';
import { useEditorStore } from './store';
import { handleEditorKeyDown } from './keyboard';

describe('keyboard navigation and shortcuts (T074)', () => {
  beforeEach(() => {
    const pipe = structuredClone(graveyard) as unknown as Pipe;
    useEditorStore.getState().replaceDocument({
      pipe,
      layout: autoLayout(pipe),
    });
  });

  it('moves selection to upstream (←) and downstream (→) neighbours', () => {
    // In graveyard-shift-ai-news: hn -> merge -> ai -> unique -> newest -> top10 -> out
    useEditorStore.getState().select({ kind: 'node', id: 'ai' });

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: 'merge',
    });

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: 'ai',
    });
  });

  it('moves selection between siblings in the same rank with ↑ and ↓', () => {
    // hn and arxiv are both rank-0 sources
    const computed = autoLayout(useEditorStore.getState().pipe, useEditorStore.getState().layout);
    const hnY = computed['hn']!.y;
    const arxivY = computed['arxiv']!.y;
    const topId = hnY <= arxivY ? 'hn' : 'arxiv';
    const bottomId = hnY <= arxivY ? 'arxiv' : 'hn';

    useEditorStore.getState().select({ kind: 'node', id: topId });
    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: bottomId,
    });

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: topId,
    });
  });

  it('moves the selected node by 20 px on Shift+arrows', () => {
    useEditorStore.getState().select({ kind: 'node', id: 'top10' });
    const before = autoLayout(useEditorStore.getState().pipe, useEditorStore.getState().layout)[
      'top10'
    ]!;

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true }));
    const afterRight = useEditorStore.getState().layout['top10']!;
    expect(afterRight).toEqual({ x: before.x + 20, y: before.y });

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true }));
    const afterDown = useEditorStore.getState().layout['top10']!;
    expect(afterDown).toEqual({ x: before.x + 20, y: before.y + 20 });
  });

  it('Enter requests panel field focus, C opens Connect, Delete removes, Ctrl+D duplicates', () => {
    const onOpenConnect = vi.fn();
    useEditorStore.getState().select({ kind: 'node', id: 'top10' });

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }), {
      onOpenConnect,
    });
    expect(useEditorStore.getState().focusedFieldRequest?.nodeId).toBe('top10');
    expect(useEditorStore.getState().focusedFieldRequest?.fieldKey).toBe('count');

    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'c' }), {
      onOpenConnect,
    });
    expect(onOpenConnect).toHaveBeenCalledWith('top10');

    // Ctrl+D duplicates top10 -> selects the duplicate
    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true }));
    const dupSelection = useEditorStore.getState().selection;
    expect(dupSelection?.kind).toBe('node');
    const dupId = dupSelection?.kind === 'node' ? dupSelection.id : '';
    expect(dupId).not.toBe('top10');
    expect(useEditorStore.getState().pipe.nodes.some((n) => n.id === dupId)).toBe(true);

    // Delete removes the duplicate node
    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'Delete' }));
    expect(useEditorStore.getState().pipe.nodes.some((n) => n.id === dupId)).toBe(false);
  });

  it('Ctrl+Z and Ctrl+Shift+Z do nothing while focus is inside a text input', () => {
    useEditorStore.getState().setPipeName('Edited Pipe Name');
    expect(useEditorStore.getState().pipe.name).toBe('Edited Pipe Name');

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const undoInInput = new KeyboardEvent('keydown', {
      key: 'z',
      ctrlKey: true,
      bubbles: true,
    });
    Object.defineProperty(undoInInput, 'target', { value: input });
    handleEditorKeyDown(undoInInput);

    // Must NOT undo while inside input
    expect(useEditorStore.getState().pipe.name).toBe('Edited Pipe Name');

    input.remove();

    // Outside input, Ctrl+Z undoes the change
    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    expect(useEditorStore.getState().pipe.name).toBe('Graveyard Shift AI News');

    // Ctrl+Shift+Z redoes the change
    handleEditorKeyDown(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true }));
    expect(useEditorStore.getState().pipe.name).toBe('Edited Pipe Name');
  });

  it('Esc returns focus to the selected node card element', () => {
    const nodeEl = document.createElement('div');
    nodeEl.setAttribute('data-testid', 'pipe-node-card-top10');
    nodeEl.tabIndex = 0;
    document.body.appendChild(nodeEl);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    useEditorStore.getState().select({ kind: 'node', id: 'top10' });

    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    });
    Object.defineProperty(escEvent, 'target', { value: input });
    handleEditorKeyDown(escEvent);

    expect(document.activeElement).toBe(nodeEl);

    nodeEl.remove();
    input.remove();
  });
});
