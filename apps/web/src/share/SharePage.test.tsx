import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import published from '../../tests/fixtures/publish/published-get.json';
import shareRun from '../../tests/fixtures/publish/share-run.json';
import { useEditorStore } from '../editor/store';
import * as client from '../publish/client';
import type { PublishedPipe, SharedRun } from '../publish/guards';
import { useRunStore } from '../run/store';
import { SharePage } from './SharePage';
import { resetSharedRunnerForTests } from './sharedRunner';

vi.mock('../publish/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../publish/client')>();
  return { ...actual, getPublished: vi.fn(), runPublished: vi.fn() };
});

const getMock = vi.mocked(client.getPublished);
const runMock = vi.mocked(client.runPublished);
const definition = published as unknown as PublishedPipe;
const run = shareRun as unknown as SharedRun;
const ID = 'a2b3c4d5e6f7';

beforeEach(() => {
  getMock.mockReset();
  runMock.mockReset();
  useRunStore.getState().reset();
  resetSharedRunnerForTests();
  window.localStorage.clear();
});

async function openReady(): Promise<void> {
  getMock.mockResolvedValue({ ok: true, value: definition });
  render(<SharePage id={ID} />);
  await screen.findByTestId('share-title');
}

describe('SharePage', () => {
  it('goes from loading to ready: name, description, graph and the announcement', async () => {
    getMock.mockResolvedValue({ ok: true, value: definition });
    render(<SharePage id={ID} />);

    expect(screen.getByTestId('share-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('share-title')).toHaveTextContent('Two Sources');
    expect(screen.getByTestId('share-description')).toHaveTextContent(
      'Hacker News and arXiv merged, newest first.',
    );
    expect(screen.getByTestId('pipe-node-card-hn')).toBeInTheDocument();
    expect(screen.getByTestId('share-announcer')).toHaveTextContent(
      "Loaded 'Two Sources' with 5 nodes.",
    );
  });

  it('has no palette, side panel, Publish or editing control, and says it is read-only', async () => {
    await openReady();

    expect(screen.getByTestId('share-readonly')).toHaveTextContent('This page is read-only.');
    expect(screen.queryByTestId('publish-open')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^publish/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tidy up/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/summoning circle/i)).not.toBeInTheDocument();
  });

  it('shows the laid-to-rest page with a way home when the pipe is gone', async () => {
    getMock.mockResolvedValue({
      ok: false,
      error: { kind: 'gone', message: 'This pipe has been laid to rest.' },
    });
    render(<SharePage id={ID} />);

    const gone = await screen.findByTestId('share-gone');
    expect(gone).toHaveTextContent('This pipe has been laid to rest.');
    expect(screen.getByRole('link', { name: /back to phantom pipes/i })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('shows an unavailable state and loads on Try again', async () => {
    const user = userEvent.setup();
    getMock.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'store_unavailable',
        message: 'The crypt is unreachable. Try again in a few minutes.',
      },
    });
    getMock.mockResolvedValueOnce({ ok: true, value: definition });
    render(<SharePage id={ID} />);

    expect(await screen.findByTestId('share-unavailable')).toHaveTextContent(
      'The crypt is unreachable.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByTestId('share-title')).toBeInTheDocument();
  });

  it('refuses a document that is not a pipe', async () => {
    getMock.mockResolvedValue({
      ok: true,
      value: { ...definition, pipe: { nope: true } as unknown as PublishedPipe['pipe'] },
    });
    render(<SharePage id={ID} />);

    expect(await screen.findByTestId('share-unavailable')).toHaveTextContent(
      'This pipe could not be read.',
    );
  });

  it('runs: shows statuses, the output list and "As of N seconds ago"', async () => {
    const user = userEvent.setup();
    runMock.mockResolvedValue({ ok: true, value: run });
    await openReady();

    await user.click(screen.getByTestId('share-run'));

    expect(await screen.findByTestId('share-age')).toHaveTextContent('As of 42 seconds ago');
    expect(screen.getByText('LLM Agents in the Midnight Crypt')).toBeInTheDocument();
    expect(screen.getByTestId('pipe-node-card-hn')).toHaveAttribute(
      'aria-label',
      expect.stringMatching(/items/),
    );
    expect(screen.getByTestId('share-announcer')).toHaveTextContent('Run finished: 2 items');
  });

  it('shows "Running…" while the run is in flight', async () => {
    const user = userEvent.setup();
    let finish!: (value: Awaited<ReturnType<typeof client.runPublished>>) => void;
    runMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await openReady();

    await user.click(screen.getByTestId('share-run'));

    expect(await screen.findByTestId('share-status')).toHaveTextContent('Running…');
    expect(screen.getByTestId('share-run')).toBeDisabled();
    await act(async () => {
      finish({ ok: true, value: run });
    });
    await waitFor(() => {
      expect(screen.queryByTestId('share-status')).not.toBeInTheDocument();
    });
  });

  it('shows a rate limit message and keeps Run disabled meanwhile', async () => {
    const user = userEvent.setup();
    runMock.mockResolvedValue({
      ok: false,
      error: {
        kind: 'rate_limited',
        message: 'Too many runs. Try again in 60 seconds.',
        retryAt: Date.now() + 60_000,
      },
    });
    await openReady();

    await user.click(screen.getByTestId('share-run'));

    expect(await screen.findByTestId('share-error')).toHaveTextContent(
      /Too many runs\. Try again in \d+ seconds\./,
    );
    expect(screen.getByTestId('share-run')).toBeDisabled();
  });

  it('turns to the gone page when a run finds the pipe unpublished', async () => {
    const user = userEvent.setup();
    runMock.mockResolvedValue({
      ok: false,
      error: { kind: 'gone', message: 'This pipe has been laid to rest.' },
    });
    await openReady();

    await user.click(screen.getByTestId('share-run'));

    expect(await screen.findByTestId('share-gone')).toBeInTheDocument();
  });

  it('offers the JSON and RSS links with Copy buttons and a link to open a copy', async () => {
    await openReady();

    expect(screen.getByTestId('share-link-json')).toHaveValue(definition.links.json);
    expect(screen.getByTestId('share-link-rss')).toHaveValue(definition.links.rss);
    expect(screen.getByTestId('share-copy-json')).toBeInTheDocument();
    expect(screen.getByTestId('share-copy-rss')).toBeInTheDocument();
    expect(screen.getByTestId('share-copy')).toHaveAttribute('href', `/?copy=${ID}`);
  });

  it('shows hostile item text as plain text and links only for web addresses', async () => {
    const user = userEvent.setup();
    const hostile: SharedRun = {
      ...run,
      result: {
        ...run.result,
        output: [
          {
            title: 'Fish & chips <img src=x onerror=alert(1)>',
            link: 'javascript:alert(1)',
            published: '2026-11-17T03:00:00Z',
            summary: '<script>alert(2)</script>',
            extra: {},
          },
        ],
      },
    };
    runMock.mockResolvedValue({ ok: true, value: hostile });
    await openReady();

    await user.click(screen.getByTestId('share-run'));

    expect(await screen.findByText(/Fish & chips/)).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it("is not saved as the visitor's draft and needs no browser storage", async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await openReady();

    expect(setItem).not.toHaveBeenCalled();
    expect(useEditorStore.getState().lastOrigin).toBe('example');
    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('asks search engines not to index it while it is shown', async () => {
    getMock.mockResolvedValue({ ok: true, value: definition });
    const { unmount } = render(<SharePage id={ID} />);
    await screen.findByTestId('share-title');

    expect(document.querySelector('meta[name="robots"][content="noindex"]')).not.toBeNull();
    unmount();
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });
});
