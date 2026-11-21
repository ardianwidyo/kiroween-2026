import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import definition from '../../tests/fixtures/publish/published-get.json';
import { autoLayout } from '../editor/layout';
import { useEditorStore } from '../editor/store';
import type { Pipe } from '../pipe/schema';
import * as client from '../publish/client';
import type { PublishedPipe } from '../publish/guards';
import { readKey, saveKey } from '../publish/keys';
import { initialState, usePublishStore } from '../publish/store';
import { PublishMenu } from './PublishMenu';

vi.mock('../publish/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../publish/client')>();
  return {
    ...actual,
    publish: vi.fn(),
    getPublished: vi.fn(),
    updatePublished: vi.fn(),
    unpublish: vi.fn(),
  };
});

const getMock = vi.mocked(client.getPublished);
const updateMock = vi.mocked(client.updatePublished);
const unpublishMock = vi.mocked(client.unpublish);
const published = definition as unknown as PublishedPipe;
const ID = 'a2b3c4d5e6f7';
const KEY = 'k'.repeat(32);

function pipeWithSource(): Pipe {
  return {
    schemaVersion: 1,
    id: 'one',
    name: 'One',
    description: '',
    nodes: [
      {
        id: 'hn',
        type: 'source.feed',
        label: 'HN',
        config: { url: 'https://hnrss.org/frontpage' },
      },
      { id: 'out', type: 'output', label: 'Out', config: {} },
    ],
    edges: [{ from: 'hn', to: 'out' }],
  };
}

function loadPublished(withKey: boolean): void {
  const pipe = pipeWithSource();
  useEditorStore
    .getState()
    .replaceDocument(
      { pipe, layout: autoLayout(pipe) },
      { origin: 'draft', published: { id: ID } },
    );
  if (withKey) saveKey(ID, KEY);
}

async function openPanel(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<PublishMenu />);
  await user.click(screen.getByTestId('publish-open'));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  getMock.mockReset();
  updateMock.mockReset();
  unpublishMock.mockReset();
  window.localStorage.clear();
  usePublishStore.setState({ machine: initialState, announcement: '' });
  getMock.mockResolvedValue({ ok: true, value: published });
});

describe('PublishMenu: manage a published pipe', () => {
  it('shows Update and Unpublish, with the links read from the service', async () => {
    loadPublished(true);
    await openPanel();

    expect(await screen.findByTestId('publish-link-page')).toHaveValue(published.links.page);
    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Update');
    expect(screen.getByTestId('publish-unpublish')).toBeInTheDocument();
    expect(getMock).toHaveBeenCalledWith(ID, expect.anything());
  });

  it('looks the key up by the id of a restored draft', async () => {
    loadPublished(true);
    await openPanel();

    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Update');
    expect(screen.getByTestId('publish-key')).toHaveValue(KEY);
  });

  it('Update asks first; declining changes nothing, confirming calls the service', async () => {
    updateMock.mockResolvedValue({ ok: true, value: published });
    loadPublished(true);
    const user = await openPanel();
    await screen.findByTestId('publish-link-page');

    await user.click(screen.getByTestId('publish-submit'));
    expect(
      screen.getByText(
        'Replace the published version? The old version will no longer be available.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(updateMock).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('publish-submit'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Update' }),
    );

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith(ID, useEditorStore.getState().pipe, KEY);
    });
    expect(await screen.findByText(/Updated\. The same three links/)).toBeInTheDocument();
    expect(screen.getByTestId('publish-announcer')).toHaveTextContent('Updated.');
  });

  it('a 401 on Update shows "That key does not open this pipe."', async () => {
    updateMock.mockResolvedValue({
      ok: false,
      error: { kind: 'invalid_key', message: 'That key does not open this pipe.' },
    });
    loadPublished(true);
    const user = await openPanel();
    await screen.findByTestId('publish-link-page');

    await user.click(screen.getByTestId('publish-submit'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Update' }),
    );

    expect(await screen.findByTestId('publish-message')).toHaveTextContent(
      'That key does not open this pipe.',
    );
  });

  it('Unpublish asks first; declining changes nothing', async () => {
    loadPublished(true);
    const user = await openPanel();
    await screen.findByTestId('publish-link-page');

    await user.click(screen.getByTestId('publish-unpublish'));
    expect(
      screen.getByText('Lay this pipe to rest? Its three links will stop working.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(unpublishMock).not.toHaveBeenCalled();
    expect(useEditorStore.getState().published).toEqual({ id: ID });
    expect(readKey(ID)).toBe(KEY);
  });

  it('confirming Unpublish forgets the key and returns to the unpublished state', async () => {
    unpublishMock.mockResolvedValue({ ok: true, value: undefined });
    loadPublished(true);
    const user = await openPanel();
    await screen.findByTestId('publish-link-page');

    await user.click(screen.getByTestId('publish-unpublish'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Unpublish' }),
    );

    await waitFor(() => {
      expect(unpublishMock).toHaveBeenCalledWith(ID, KEY);
    });
    await waitFor(() => {
      expect(useEditorStore.getState().published).toBeNull();
    });
    expect(readKey(ID)).toBeNull();
    expect(await screen.findByTestId('publish-submit')).toHaveTextContent('Publish');
    expect(screen.getByTestId('publish-announcer')).toHaveTextContent('Laid to rest.');
    expect(screen.queryByTestId('publish-unpublish')).not.toBeInTheDocument();
  });

  it('offers a new copy and a key field when the pipe is published but the key is not here', async () => {
    loadPublished(false);
    await openPanel();

    expect(screen.getByTestId('publish-message')).toHaveTextContent(
      /published from another browser/,
    );
    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Publish a new copy');
    expect(screen.getByTestId('publish-key-input')).toBeInTheDocument();
    expect(getMock).not.toHaveBeenCalled();
  });

  it('entering a key stores it and turns the panel into Update and Unpublish', async () => {
    loadPublished(false);
    const user = await openPanel();

    await user.type(screen.getByTestId('publish-key-input'), KEY);
    await user.click(screen.getByTestId('publish-key-save'));

    expect(readKey(ID)).toBe(KEY);
    expect(await screen.findByTestId('publish-unpublish')).toBeInTheDocument();
    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Update');
  });

  it('treats a pipe that was unpublished elsewhere as no longer published', async () => {
    getMock.mockResolvedValue({
      ok: false,
      error: { kind: 'gone', message: 'This pipe has been laid to rest.' },
    });
    loadPublished(true);
    await openPanel();

    await waitFor(() => {
      expect(useEditorStore.getState().published).toBeNull();
    });
    expect(readKey(ID)).toBeNull();
    expect(screen.getByTestId('publish-announcer')).toHaveTextContent(
      'This pipe has been laid to rest.',
    );
  });
});
