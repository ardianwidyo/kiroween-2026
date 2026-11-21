import { beforeEach, describe, expect, it } from 'vitest';
import type { Pipe } from '../pipe/schema';
import { DRAFT_STORAGE_KEY, loadDraft, parse, saveDraft, serialize } from './draft';
import { autoLayout } from './layout';
import { createEmptyPipe, useEditorStore, type DocumentOrigin } from './store';

const ID = 'a2b3c4d5e6f7';

function replace(origin: DocumentOrigin, published?: { id: string } | null): void {
  const pipe: Pipe = createEmptyPipe();
  useEditorStore.getState().replaceDocument(
    { pipe, layout: autoLayout(pipe) },
    {
      origin,
      ...(published !== undefined ? { published } : {}),
    },
  );
}

beforeEach(() => {
  window.localStorage.clear();
  replace('new');
});

describe('editor store: published', () => {
  it('is set by setPublished', () => {
    useEditorStore.getState().setPublished({ id: ID });
    expect(useEditorStore.getState().published).toEqual({ id: ID });
  });

  it.each(['default', 'seance', 'import', 'example', 'new'] as const)(
    'is cleared when a document replaces it with origin %s',
    (origin) => {
      useEditorStore.getState().setPublished({ id: ID });
      replace(origin, { id: ID });
      expect(useEditorStore.getState().published).toBeNull();
    },
  );

  it('is restored for the draft origin', () => {
    replace('draft', { id: ID });
    expect(useEditorStore.getState().published).toEqual({ id: ID });
  });

  it('is cleared when a summoned pipe is shown', () => {
    useEditorStore.getState().setPublished({ id: ID });
    useEditorStore.getState().summonDocument({ pipe: createEmptyPipe() });
    expect(useEditorStore.getState().published).toBeNull();
  });

  it('is not touched by editing, undo or redo', () => {
    useEditorStore.getState().setPublished({ id: ID });
    useEditorStore.getState().addNode('sort');
    useEditorStore.getState().undo();
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().published).toEqual({ id: ID });
  });
});

describe('draft envelope: published', () => {
  const pipe = createEmptyPipe();

  it('round-trips an optional published id', () => {
    saveDraft({ pipe, layout: {}, published: { id: ID } });
    const loaded = loadDraft();
    expect(loaded.ok && loaded.value.published).toEqual({ id: ID });
  });

  it('still loads an older draft without the field', () => {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, serialize({ pipe, layout: {} }));
    const loaded = loadDraft();
    expect(loaded.ok).toBe(true);
    expect(loaded.ok && loaded.value.published).toBeUndefined();
  });

  it('ignores a malformed published id', () => {
    const text = JSON.stringify({
      ...(JSON.parse(serialize({ pipe, layout: {} })) as object),
      published: { id: '../etc' },
    });
    const parsed = parse(text);
    expect(parsed.ok && parsed.value.published).toBeUndefined();
  });

  it('an export file never contains published or a key', () => {
    const text = serialize({ pipe, layout: {} });
    expect(text).not.toContain('published');
    expect(text).not.toContain('manageKey');
  });
});
