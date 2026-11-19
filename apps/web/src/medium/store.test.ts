import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { autoLayout } from '../editor/layout';
import { createEmptyPipe, useEditorStore } from '../editor/store';
import type { Pipe } from '../pipe/schema';
import { initialState } from './machine';
import { selectIsCatalogNode, startCatalogMarkSync, useMediumStore } from './store';

const summoned = graveyard as unknown as Pipe;
const HN_URL = 'https://hnrss.org/frontpage';

let stopSync: () => void = () => undefined;

function summonWithMarks(): void {
  useEditorStore.getState().summonDocument({ pipe: summoned });
  const editor = useEditorStore.getState();
  useMediumStore.getState().setCatalogMarks({
    token: editor.materializeToken,
    nodes: new Map([['hn', HN_URL]]),
  });
}

const marked = (id: string): boolean => selectIsCatalogNode(useMediumStore.getState().catalog, id);

describe('catalog marks', () => {
  beforeEach(() => {
    const empty = createEmptyPipe();
    useEditorStore.getState().replaceDocument({ pipe: empty, layout: autoLayout(empty) });
    useMediumStore.setState({ machine: initialState, catalog: null, announcement: '' });
    stopSync = startCatalogMarkSync();
  });

  afterEach(() => {
    stopSync();
  });

  it('marks a node right after a summon', () => {
    summonWithMarks();

    expect(marked('hn')).toBe(true);
    expect(marked('arxiv')).toBe(false);
  });

  it('keeps the mark through edits that do not touch the address', () => {
    summonWithMarks();

    useEditorStore.getState().relabel('hn', 'Hacker News (mine)');
    useEditorStore.getState().moveNode('hn', { x: 10, y: 20 });

    expect(marked('hn')).toBe(true);
  });

  it('removes the mark when the address is changed', () => {
    summonWithMarks();

    useEditorStore.getState().updateConfig('hn', { url: 'https://mine.example/feed.xml' });

    expect(marked('hn')).toBe(false);
    expect(useMediumStore.getState().catalog).toBeNull();
  });

  it('removes the mark when the node is deleted', () => {
    summonWithMarks();

    useEditorStore.getState().removeNode('hn');

    expect(marked('hn')).toBe(false);
  });

  it('drops every mark when another document replaces the summoned one', () => {
    summonWithMarks();

    useEditorStore
      .getState()
      .replaceDocument({ pipe: summoned, layout: {} }, { origin: 'example' });

    expect(useMediumStore.getState().catalog).toBeNull();
  });

  it('drops the marks when undo goes back past the summon', () => {
    summonWithMarks();

    useEditorStore.getState().undo();

    expect(useMediumStore.getState().catalog).toBeNull();
  });

  it('does nothing when there are no marks', () => {
    useEditorStore.getState().summonDocument({ pipe: summoned });

    expect(useMediumStore.getState().catalog).toBeNull();
  });
});
