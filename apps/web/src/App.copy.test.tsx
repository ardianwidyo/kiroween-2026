import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import published from '../tests/fixtures/publish/published-get.json';
import gone from '../tests/fixtures/publish/error-gone.json';
import { App } from './App';
import { serialize } from './editor/draft';
import { autoLayout } from './editor/layout';
import { createEmptyPipe, useEditorStore } from './editor/store';
import type { Pipe } from './pipe/schema';
import { useRunStore } from './run/store';

const ID = 'a2b3c4d5e6f7';

function mockFetch(copyStatus: number): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = typeof input === 'string' ? input : input.toString();
    const json = (body: unknown, status = 200): Promise<Response> =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    if (url.endsWith('/api/pipes')) return json({ pipes: [] });
    if (url.endsWith(`/api/published/${ID}`)) {
      return copyStatus === 200 ? json(published) : json(gone, copyStatus);
    }
    return json({}, 404);
  });
}

function workInProgress(): Pipe {
  return { ...createEmptyPipe(), id: 'my-work', name: 'My Work' };
}

function storeDraft(pipe: Pipe): void {
  window.localStorage.setItem(
    'phantom-pipes:draft:v1',
    serialize({ pipe, layout: autoLayout(pipe) }),
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  useRunStore.getState().reset();
  const empty = createEmptyPipe();
  useEditorStore.getState().replaceDocument({ pipe: empty, layout: autoLayout(empty) });
  window.history.replaceState(null, '', `/?copy=${ID}`);
});

describe('App: ?copy={id}', () => {
  it('loads an unlinked copy, removes the parameter and asks nothing when there is no work', async () => {
    mockFetch(200);
    render(<App />);

    await waitFor(() => {
      expect(useEditorStore.getState().pipe.name).toBe('Two Sources');
    });
    const state = useEditorStore.getState();
    expect(state.published).toBeNull();
    expect(state.lastOrigin).toBe('import');
    expect(state.dirtySinceLoad).toBe(true);
    expect(window.location.search).toBe('');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks first when the visitor has work to lose; declining keeps their pipe', async () => {
    mockFetch(200);
    storeDraft(workInProgress());
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Replace current pipe?');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(useEditorStore.getState().pipe.name).toBe('My Work');
    expect(window.location.search).toBe('');
  });

  it('confirming loads the copy, and one undo brings the earlier pipe back', async () => {
    mockFetch(200);
    storeDraft(workInProgress());
    const user = userEvent.setup();
    render(<App />);

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Open the copy' }));

    await waitFor(() => {
      expect(useEditorStore.getState().pipe.name).toBe('Two Sources');
    });
    expect(useEditorStore.getState().published).toBeNull();
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().pipe.name).toBe('My Work');
  });

  it('shows a toast and leaves the editor as it was when the pipe is gone', async () => {
    mockFetch(404);
    storeDraft(workInProgress());
    render(<App />);

    await waitFor(() => {
      expect(useEditorStore.getState().toast).toBe('That pipe has been laid to rest');
    });
    expect(useEditorStore.getState().pipe.name).toBe('My Work');
    expect(window.location.search).toBe('');
  });

  it('ignores a malformed copy parameter', async () => {
    mockFetch(200);
    window.history.replaceState(null, '', '/?copy=../../etc');
    render(<App />);

    await screen.findByLabelText('Pipe name');
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/published'),
      expect.anything(),
    );
  });
});
