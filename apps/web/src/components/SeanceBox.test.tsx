import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import statusAvailable from '../../tests/fixtures/medium/status-available.json';
import summonPipe from '../../tests/fixtures/medium/summon-pipe.json';
import { createEmptyPipe, useEditorStore } from '../editor/store';
import { autoLayout } from '../editor/layout';
import * as client from '../medium/client';
import { initialState } from '../medium/machine';
import type { MediumStatus, SummonResponse } from '../medium/guards';
import { useMediumStore } from '../medium/store';
import { useRunStore } from '../run/store';
import { SeanceBox } from './SeanceBox';

vi.mock('../medium/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../medium/client')>();
  return { ...actual, summon: vi.fn(), getMediumStatus: vi.fn() };
});

const summonMock = vi.mocked(client.summon);
const statusMock = vi.mocked(client.getMediumStatus);

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function renderBox(status: MediumStatus = statusAvailable as MediumStatus) {
  statusMock.mockResolvedValue({ ok: true, value: status });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <SeanceBox />
    </QueryClientProvider>,
  );
}

const pipeResponse = summonPipe as unknown as SummonResponse;

beforeEach(() => {
  summonMock.mockReset();
  statusMock.mockReset();
  const empty = createEmptyPipe();
  useEditorStore.getState().replaceDocument({ pipe: empty, layout: autoLayout(empty) });
  useRunStore.getState().reset();
  useMediumStore.setState({
    machine: initialState,
    catalog: null,
    announcement: '',
    exampleId: null,
  });
});

describe('SeanceBox', () => {
  it('disables Summon for an empty or whitespace-only prompt', async () => {
    const user = userEvent.setup();
    renderBox();
    const summon = screen.getByTestId('seance-summon');
    expect(summon).toBeDisabled();

    await user.type(screen.getByTestId('seance-input'), '   ');
    expect(summon).toBeDisabled();

    await user.type(screen.getByTestId('seance-input'), 'hello');
    expect(summon).toBeEnabled();
  });

  it('submits the trimmed request with Ctrl+Enter', async () => {
    const user = userEvent.setup();
    summonMock.mockResolvedValue({ ok: true, value: pipeResponse });
    renderBox();

    await user.type(screen.getByTestId('seance-input'), '  tech news  ');
    await user.keyboard('{Control>}{Enter}{/Control}');

    expect(summonMock).toHaveBeenCalledTimes(1);
    expect(summonMock.mock.calls[0]?.[0]).toEqual({ request: 'tech news', exampleId: null });
  });

  it('shows a summoning state, disables the form and leaves the canvas alone', async () => {
    const user = userEvent.setup();
    const pending = deferred<Awaited<ReturnType<typeof client.summon>>>();
    summonMock.mockReturnValue(pending.promise);
    renderBox();
    const before = useEditorStore.getState().pipe;

    await user.type(screen.getByTestId('seance-input'), 'tech news');
    await user.click(screen.getByTestId('seance-summon'));

    expect(screen.getByTestId('seance-status')).toHaveTextContent('Summoning…');
    expect(screen.getByTestId('seance-input')).toBeDisabled();
    expect(screen.getByTestId('seance-summon')).toBeDisabled();
    expect(screen.getByTestId('seance-cancel')).toBeEnabled();
    expect(useEditorStore.getState().pipe).toBe(before);

    await act(async () => {
      pending.resolve({ ok: true, value: pipeResponse });
      await pending.promise;
    });
  });

  it('shows the name and description as plain text after a summon', async () => {
    const user = userEvent.setup();
    const hostile = {
      ...(pipeResponse as Extract<SummonResponse, { outcome: 'pipe' }>),
      name: '<b>Bold</b> News',
      description: '<img src=x onerror=alert(1)> Stories.',
    };
    summonMock.mockResolvedValue({ ok: true, value: hostile });
    renderBox();

    await user.type(screen.getByTestId('seance-input'), 'tech news');
    await user.click(screen.getByTestId('seance-summon'));

    const caption = await screen.findByTestId('seance-caption');
    expect(caption).toHaveTextContent('<b>Bold</b> News');
    expect(caption).toHaveTextContent('<img src=x onerror=alert(1)> Stories.');
    expect(caption.querySelector('b, img')).toBeNull();
    expect(useEditorStore.getState().lastOrigin).toBe('seance');
  });

  it('announces the summoned pipe and its node count', async () => {
    const user = userEvent.setup();
    summonMock.mockResolvedValue({ ok: true, value: pipeResponse });
    renderBox();

    await user.type(screen.getByTestId('seance-input'), 'tech news');
    await user.click(screen.getByTestId('seance-summon'));

    await waitFor(() => {
      expect(screen.getByTestId('seance-announcer')).toHaveTextContent(
        "Summoned 'AI Tech News' with 8 nodes.",
      );
    });
  });

  it('shows no counter below 800 characters and a polite one from 800', async () => {
    renderBox();
    const input = screen.getByTestId('seance-input');

    expect(screen.queryByTestId('seance-counter')).toBeNull();

    await userEventPaste(input, 'x'.repeat(799));
    expect(screen.queryByTestId('seance-counter')).toBeNull();

    await userEventPaste(input, 'x'.repeat(800));
    const counter = screen.getByTestId('seance-counter');
    expect(counter).toHaveTextContent('200 characters left');
    expect(counter).toHaveAttribute('aria-live', 'polite');

    await userEventPaste(input, 'x'.repeat(1000));
    expect(screen.getByTestId('seance-counter')).toHaveTextContent('0 characters left');
  });

  it('limits the prompt to 1000 characters', () => {
    renderBox();

    expect(screen.getByTestId('seance-input')).toHaveAttribute('maxLength', '1000');
  });
});

describe('SeanceBox example requests', () => {
  const example = (statusAvailable as MediumStatus).examples[0]!;

  beforeEach(() => {
    summonMock.mockReset();
    useMediumStore.setState({
      machine: initialState,
      catalog: null,
      announcement: '',
      exampleId: null,
    });
  });

  it('shows a chip for every example from the status', async () => {
    renderBox();

    expect(await screen.findByTestId(`seance-example-${example.id}`)).toHaveTextContent(
      example.request,
    );
  });

  it('fills the prompt without summoning when a chip is chosen', async () => {
    const user = userEvent.setup();
    renderBox();

    await user.click(await screen.findByTestId(`seance-example-${example.id}`));

    expect(screen.getByTestId('seance-input')).toHaveValue(example.request);
    expect(summonMock).not.toHaveBeenCalled();
    expect(useMediumStore.getState().exampleId).toBe(example.id);
  });

  it('sends the example id when the example is summoned unchanged', async () => {
    const user = userEvent.setup();
    summonMock.mockResolvedValue({ ok: true, value: pipeResponse });
    renderBox();

    await user.click(await screen.findByTestId(`seance-example-${example.id}`));
    await user.click(screen.getByTestId('seance-summon'));

    expect(summonMock.mock.calls[0]?.[0]).toEqual({
      request: example.request,
      exampleId: example.id,
    });
  });

  it('forgets the example once the text is edited', async () => {
    const user = userEvent.setup();
    summonMock.mockResolvedValue({ ok: true, value: pipeResponse });
    renderBox();

    await user.click(await screen.findByTestId(`seance-example-${example.id}`));
    await user.type(screen.getByTestId('seance-input'), ' please');

    expect(useMediumStore.getState().exampleId).toBeNull();
    await user.click(screen.getByTestId('seance-summon'));
    expect(summonMock.mock.calls[0]?.[0]).toEqual({
      request: `${example.request} please`,
      exampleId: null,
    });
  });

  it('shows no chips when the status has no examples', async () => {
    renderBox({ ...(statusAvailable as MediumStatus), examples: [] });
    await screen.findByTestId('seance-summon');

    expect(screen.queryByRole('list', { name: 'Example séances' })).toBeNull();
  });
});

async function userEventPaste(input: HTMLElement, text: string): Promise<void> {
  const user = userEvent.setup();
  await user.clear(input);
  await user.click(input);
  await user.paste(text);
}

describe('SeanceBox after an outage', () => {
  const unreachable: MediumStatus = {
    ...(statusAvailable as MediumStatus),
    available: false,
    reason: 'unreachable',
  };

  beforeEach(() => {
    summonMock.mockReset();
    useMediumStore.setState({
      machine: initialState,
      catalog: null,
      announcement: '',
      exampleId: null,
    });
  });

  it.each([['timeout'], ['provider'], ['unavailable']] as const)(
    'reads the status again after a %s failure and then blocks typed requests',
    async (kind) => {
      const user = userEvent.setup();
      renderBox();
      statusMock.mockReset();
      statusMock.mockResolvedValue({ ok: true, value: unreachable });
      summonMock.mockResolvedValue({ ok: false, error: { kind, message: 'It broke.' } });
      await screen.findByTestId('seance-summon');
      expect(screen.queryByTestId('seance-unavailable')).toBeNull();

      await user.type(screen.getByTestId('seance-input'), 'my own request');
      await user.click(screen.getByTestId('seance-summon'));

      await waitFor(() => {
        expect(screen.getByTestId('seance-unavailable')).toHaveTextContent(
          'The medium lost its way to the other side.',
        );
      });
      expect(statusMock).toHaveBeenCalled();
      expect(screen.getByTestId('seance-summon')).toBeDisabled();
    },
  );

  it('reads the status again after a saved answer stood in for the medium', async () => {
    const user = userEvent.setup();
    const saved = {
      ...(pipeResponse as Extract<SummonResponse, { outcome: 'pipe' }>),
      savedAnswer: true,
    };
    renderBox();
    statusMock.mockReset();
    statusMock.mockResolvedValue({ ok: true, value: unreachable });
    summonMock.mockResolvedValue({ ok: true, value: saved });

    await user.click(await screen.findByTestId('seance-example-ai-tech-news'));
    await user.click(screen.getByTestId('seance-summon'));

    await waitFor(() => {
      expect(screen.getByTestId('seance-unavailable')).toBeInTheDocument();
    });
  });

  it('does not read the status again after a decline or a failed check', async () => {
    const user = userEvent.setup();
    summonMock.mockResolvedValue({
      ok: true,
      value: { outcome: 'declined', reason: 'Only pipes.', attempts: 1 },
    });
    renderBox();
    await screen.findByTestId('seance-summon');
    const calls = statusMock.mock.calls.length;

    await user.type(screen.getByTestId('seance-input'), 'a poem');
    await user.click(screen.getByTestId('seance-summon'));
    await screen.findByTestId('seance-message');

    expect(statusMock.mock.calls.length).toBe(calls);
  });
});

describe('SeanceBox summoning indicator', () => {
  beforeEach(() => {
    summonMock.mockReset();
    useMediumStore.setState({
      machine: initialState,
      catalog: null,
      announcement: '',
      exampleId: null,
    });
  });

  it('uses the fog effect on a decorative layer and keeps the text readable', async () => {
    const user = userEvent.setup();
    const pending = deferred<Awaited<ReturnType<typeof client.summon>>>();
    summonMock.mockReturnValue(pending.promise);
    renderBox();

    await user.type(screen.getByTestId('seance-input'), 'tech news');
    await user.click(screen.getByTestId('seance-summon'));

    const status = screen.getByTestId('seance-status');
    expect(status).toHaveTextContent('Summoning…');
    const fog = screen.getByTestId('seance-fog');
    expect(fog).toHaveClass('fog');
    expect(fog).toHaveAttribute('aria-hidden', 'true');
    expect(fog).not.toHaveTextContent('Summoning');
    expect(status.className).not.toContain('animate-pulse');
    expect(status.querySelector('.fog')).toBe(fog);

    await act(async () => {
      pending.resolve({ ok: true, value: pipeResponse });
      await pending.promise;
    });
  });
});
