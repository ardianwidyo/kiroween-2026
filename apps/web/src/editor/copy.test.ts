import { beforeEach, describe, expect, it } from 'vitest';
import type { Pipe } from '../pipe/schema';
import { autoLayout } from './layout';
import { createEmptyPipe, useEditorStore } from './store';

const ID = 'a2b3c4d5e6f7';

function copyPipe(): Pipe {
  return {
    schemaVersion: 1,
    id: 'copied',
    name: 'Copied',
    description: '',
    nodes: [
      { id: 'hn', type: 'source.feed', config: { url: 'https://hnrss.org/frontpage' } },
      { id: 'out', type: 'output', config: {} },
    ],
    edges: [{ from: 'hn', to: 'out' }],
  };
}

beforeEach(() => {
  const mine: Pipe = { ...createEmptyPipe(), id: 'mine', name: 'Mine' };
  useEditorStore.getState().replaceDocument({ pipe: mine, layout: autoLayout(mine) });
});

describe('copyDocument', () => {
  it('shows the pipe, unlinked, and marks the document as changed', () => {
    useEditorStore.getState().setPublished({ id: ID });

    useEditorStore.getState().copyDocument({ pipe: copyPipe() });

    const state = useEditorStore.getState();
    expect(state.pipe).toEqual(copyPipe());
    expect(state.published).toBeNull();
    expect(state.dirtySinceLoad).toBe(true);
    expect(state.lastOrigin).toBe('import');
    expect(Object.keys(state.layout).sort()).toEqual(['hn', 'out']);
  });

  it('keeps the undo history: one undo restores the previous document exactly', () => {
    const before = useEditorStore.getState().pipe;

    useEditorStore.getState().copyDocument({ pipe: copyPipe() });
    useEditorStore.getState().undo();

    expect(useEditorStore.getState().pipe).toEqual(before);
  });

  it('does not trigger the materialize effect', () => {
    const token = useEditorStore.getState().materializeToken;

    useEditorStore.getState().copyDocument({ pipe: copyPipe() });

    expect(useEditorStore.getState().materializeToken).toBe(token);
  });

  it('does not share objects with its input', () => {
    const input = copyPipe();

    useEditorStore.getState().copyDocument({ pipe: input });
    input.name = 'Changed afterwards';

    expect(useEditorStore.getState().pipe.name).toBe('Copied');
  });
});
