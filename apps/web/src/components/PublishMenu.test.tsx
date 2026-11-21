import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import created from '../../tests/fixtures/publish/publish-201.json';
import { autoLayout } from '../editor/layout';
import { createEmptyPipe, useEditorStore } from '../editor/store';
import type { Pipe } from '../pipe/schema';
import * as client from '../publish/client';
import type { PublishResponse } from '../publish/guards';
import { KEYS_STORAGE_KEY } from '../publish/keys';
import { initialState, usePublishStore } from '../publish/store';
import { PublishMenu } from './PublishMenu';

vi.mock('../publish/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../publish/client')>();
  return { ...actual, publish: vi.fn() };
});

const publishMock = vi.mocked(client.publish);
const response = created as PublishResponse;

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

function load(pipe: Pipe): void {
  useEditorStore.getState().replaceDocument({ pipe, layout: autoLayout(pipe) }, { origin: 'new' });
}

beforeEach(() => {
  publishMock.mockReset();
  window.localStorage.clear();
  usePublishStore.setState({ machine: initialState, announcement: '' });
  load(pipeWithSource());
});

describe('PublishMenu', () => {
  it('is disabled, with its reason as the description, while the pipe has no source', () => {
    load(createEmptyPipe());
    render(<PublishMenu />);
    const button = screen.getByTestId('publish-open');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Add a source node first.');
  });

  it('is disabled while the pipe has local problems', () => {
    const broken = pipeWithSource();
    load({ ...broken, edges: [...broken.edges, { from: 'out', to: 'hn' }] });
    render(<PublishMenu />);
    expect(screen.getByTestId('publish-open')).toBeDisabled();
    expect(screen.getByTestId('publish-open')).toHaveAccessibleDescription(
      'Fix the problems on the canvas first.',
    );
  });

  it('publishes: shows three links and the key once, keeps the key, leaves the canvas alone', async () => {
    publishMock.mockResolvedValue({ ok: true, value: response });
    const before = JSON.stringify(useEditorStore.getState().pipe);
    const user = userEvent.setup();
    render(<PublishMenu />);

    await user.click(screen.getByTestId('publish-open'));
    await user.click(screen.getByTestId('publish-submit'));

    expect(await screen.findByTestId('publish-link-page')).toHaveValue(response.links.page);
    expect(screen.getByTestId('publish-link-json')).toHaveValue(response.links.json);
    expect(screen.getByTestId('publish-link-rss')).toHaveValue(response.links.rss);
    expect(screen.getByTestId('publish-key')).toHaveValue(response.manageKey);
    expect(screen.getByTestId('publish-message')).toHaveTextContent(
      'Keep this key. It lets you update or unpublish.',
    );
    expect(screen.getByTestId('publish-announcer')).toHaveTextContent(
      'Published. Three links are ready.',
    );
    expect(window.localStorage.getItem(KEYS_STORAGE_KEY)).toContain(response.manageKey);
    expect(useEditorStore.getState().published).toEqual({ id: response.id });
    expect(JSON.stringify(useEditorStore.getState().pipe)).toBe(before);
  });

  it('says so when the browser could not keep the key', async () => {
    publishMock.mockResolvedValue({ ok: true, value: response });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = userEvent.setup();
    render(<PublishMenu />);
    await user.click(screen.getByTestId('publish-open'));
    await user.click(screen.getByTestId('publish-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('publish-message')).toHaveTextContent(
        'Your browser could not keep this key, so copy it now.',
      );
    });
    vi.restoreAllMocks();
  });

  it('shows the failure message with a way to try again', async () => {
    publishMock.mockResolvedValue({
      ok: false,
      error: {
        kind: 'store_unavailable',
        message: 'The crypt is unreachable. Try again in a few minutes.',
      },
    });
    const user = userEvent.setup();
    render(<PublishMenu />);
    await user.click(screen.getByTestId('publish-open'));
    await user.click(screen.getByTestId('publish-submit'));

    expect(await screen.findByTestId('publish-message')).toHaveTextContent(
      'The crypt is unreachable. Try again in a few minutes.',
    );
    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Try again');
  });

  it('counts down a rate limit and keeps the action disabled meanwhile', async () => {
    publishMock.mockResolvedValue({
      ok: false,
      error: {
        kind: 'rate_limited',
        message: 'Too many publications. Try again in 60 seconds.',
        retryAt: Date.now() + 60_000,
      },
    });
    const user = userEvent.setup();
    render(<PublishMenu />);
    await user.click(screen.getByTestId('publish-open'));
    await user.click(screen.getByTestId('publish-submit'));

    expect(await screen.findByTestId('publish-message')).toHaveTextContent(
      /Too many publications\. Try again in \d+ seconds\./,
    );
    expect(screen.getByTestId('publish-submit')).toBeDisabled();
  });

  it('offers a new copy when the pipe is published but its key is not here', async () => {
    useEditorStore.getState().setPublished({ id: 'a2b3c4d5e6f7' });
    const user = userEvent.setup();
    render(<PublishMenu />);
    await user.click(screen.getByTestId('publish-open'));

    expect(screen.getByTestId('publish-message')).toHaveTextContent(
      'This pipe was published from another browser, or its key was lost. You can publish a new copy instead.',
    );
    expect(screen.getByTestId('publish-submit')).toHaveTextContent('Publish a new copy');
  });
});
