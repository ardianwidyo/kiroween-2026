import { beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { DRAFT_STORAGE_KEY } from './draft';
import { createEmptyPipe, selectHasWorkToLose, startDraftAutosave, useEditorStore } from './store';
import { autoLayout } from './layout';
import type { Pipe } from '../pipe/schema';

describe('editorStore', () => {
  beforeEach(() => {
    const empty = createEmptyPipe();
    useEditorStore.getState().replaceDocument({
      pipe: empty,
      layout: autoLayout(empty),
    });
  });

  it('resets history, sets dirtySinceLoad=false, and bumps both revisions on replaceDocument', () => {
    const s0 = useEditorStore.getState();
    const rev0 = s0.revision;
    const prevRev0 = s0.previewRevision;

    const ex = graveyard as unknown as Pipe;
    s0.replaceDocument({ pipe: ex, layout: {} }, { origin: 'example' });

    const s1 = useEditorStore.getState();
    expect(s1.pipe.id).toBe('graveyard-shift-ai-news');
    expect(s1.dirtySinceLoad).toBe(false);
    expect(s1.revision).toBe(rev0 + 1);
    expect(s1.previewRevision).toBe(prevRev0 + 1);
    expect(useEditorStore.temporal.getState().pastStates).toHaveLength(0);
  });

  it('bumps previewRevision only when pipeChanged=true on commit', () => {
    const s0 = useEditorStore.getState();
    const rev0 = s0.revision;
    const prevRev0 = s0.previewRevision;

    // Layout-only change
    s0.commit({ pipe: s0.pipe, layout: { out: { x: 200, y: 300 } } }, { pipeChanged: false });
    const s1 = useEditorStore.getState();
    expect(s1.revision).toBe(rev0 + 1);
    expect(s1.previewRevision).toBe(prevRev0);
    expect(s1.dirtySinceLoad).toBe(true);

    // Pipe change
    const nextPipe: Pipe = {
      ...s1.pipe,
      name: 'Renamed Pipe',
    };
    s1.commit({ pipe: nextPipe, layout: s1.layout }, { pipeChanged: true });
    const s2 = useEditorStore.getState();
    expect(s2.revision).toBe(rev0 + 2);
    expect(s2.previewRevision).toBe(prevRev0 + 1);
  });

  it('supports undo and redo of {pipe, layout} without including selection', () => {
    const s0 = useEditorStore.getState();
    const initialName = s0.pipe.name;

    s0.commit(
      { pipe: { ...s0.pipe, name: 'Second Name' }, layout: s0.layout },
      { pipeChanged: true },
    );
    useEditorStore.getState().select({ kind: 'node', id: 'out' });

    expect(useEditorStore.getState().pipe.name).toBe('Second Name');

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().pipe.name).toBe(initialName);
    expect(useEditorStore.getState().selection).toEqual({ kind: 'node', id: 'out' });

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().pipe.name).toBe('Second Name');
  });

  it('increments materializeToken when replaceDocument is called with origin="seance"', () => {
    const tokenBefore = useEditorStore.getState().materializeToken;
    const ex = graveyard as unknown as Pipe;
    useEditorStore.getState().replaceDocument({ pipe: ex, layout: {} }, { origin: 'seance' });
    const after = useEditorStore.getState();
    expect(after.lastOrigin).toBe('seance');
    expect(after.materializeToken).toBe(tokenBefore + 1);
  });

  it('autosaves draft 500 ms after last commit and skips when !dirtySinceLoad', () => {
    vi.useFakeTimers();
    window.localStorage.clear();
    const dispose = startDraftAutosave(500);
    try {
      const ex = graveyard as unknown as Pipe;
      // replaceDocument sets dirtySinceLoad = false -> should NOT autosave
      useEditorStore.getState().replaceDocument({ pipe: ex, layout: {} }, { origin: 'example' });
      vi.advanceTimersByTime(600);
      expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();

      // commit sets dirtySinceLoad = true -> autosaves after 500 ms
      useEditorStore.getState().setPipeName('Haunted Draft');
      vi.advanceTimersByTime(400);
      expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
      vi.advanceTimersByTime(150);
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      expect(raw).not.toBeNull();
      expect(raw).toContain('Haunted Draft');
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });
});

describe('selectHasWorkToLose', () => {
  it('is false for a freshly loaded document', () => {
    expect(selectHasWorkToLose({ dirtySinceLoad: false, restoredAt: null })).toBe(false);
  });

  it('is true after edits since load', () => {
    expect(selectHasWorkToLose({ dirtySinceLoad: true, restoredAt: null })).toBe(true);
  });

  it('is true for a restored draft even before any new edit', () => {
    expect(selectHasWorkToLose({ dirtySinceLoad: false, restoredAt: '2026-11-17T09:30:00Z' })).toBe(
      true,
    );
  });
});

describe('summonDocument', () => {
  const summoned = graveyard as unknown as Pipe;

  beforeEach(() => {
    const empty = createEmptyPipe();
    useEditorStore.getState().replaceDocument({ pipe: empty, layout: autoLayout(empty) });
  });

  it('shows the summoned pipe as a seance origin and bumps the revisions and token', () => {
    const s0 = useEditorStore.getState();

    s0.summonDocument({ pipe: summoned });

    const s1 = useEditorStore.getState();
    expect(s1.pipe.id).toBe('graveyard-shift-ai-news');
    expect(s1.lastOrigin).toBe('seance');
    expect(s1.materializeToken).toBe(s0.materializeToken + 1);
    expect(s1.revision).toBe(s0.revision + 1);
    expect(s1.previewRevision).toBe(s0.previewRevision + 1);
    expect(s1.dirtySinceLoad).toBe(true);
    expect(s1.selection).toBeNull();
    expect(Object.keys(s1.layout).sort()).toEqual(summoned.nodes.map((n) => n.id).sort());
  });

  it('does not clear the undo history: one undo restores the previous document exactly', () => {
    const before = useEditorStore.getState();
    const previous = { pipe: before.pipe, layout: before.layout };

    before.summonDocument({ pipe: summoned });
    expect(useEditorStore.temporal.getState().pastStates).toHaveLength(1);

    useEditorStore.getState().undo();
    const undone = useEditorStore.getState();
    expect({ pipe: undone.pipe, layout: undone.layout }).toEqual(previous);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().pipe.id).toBe('graveyard-shift-ai-news');
  });

  it('keeps earlier edits in the history', () => {
    const s0 = useEditorStore.getState();
    s0.commit({ pipe: { ...s0.pipe, name: 'Edited' }, layout: s0.layout }, { pipeChanged: true });

    useEditorStore.getState().summonDocument({ pipe: summoned });
    useEditorStore.getState().undo();

    expect(useEditorStore.getState().pipe.name).toBe('Edited');
  });

  it('copies the pipe instead of keeping the caller object', () => {
    const copy = structuredClone(summoned);

    useEditorStore.getState().summonDocument({ pipe: copy });

    expect(useEditorStore.getState().pipe).not.toBe(copy);
  });
});
