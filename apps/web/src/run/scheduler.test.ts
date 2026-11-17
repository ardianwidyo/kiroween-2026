import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import graveyardOk from '../../tests/fixtures/run/graveyard-ok.json';
import { useEditorStore } from '../editor/store';
import { useRunStore } from './store';
import * as client from './client';
import { resetRunnerForTests } from './runner';
import { startScheduler } from './scheduler';
import type { Pipe } from '../pipe/schema';
import type { RunResult } from './guards';

const examplePipe = graveyard as unknown as Pipe;
const okResult = graveyardOk as unknown as RunResult;

describe('live preview scheduler', () => {
  let stopScheduler: (() => void) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-17T00:00:00Z'));
    resetRunnerForTests();
    useRunStore.getState().reset();
    useEditorStore
      .getState()
      .replaceDocument({ pipe: structuredClone(examplePipe), layout: {} }, { livePreview: true });
  });

  afterEach(() => {
    if (stopScheduler) {
      stopScheduler();
      stopScheduler = null;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('applies an 800 ms trailing debounce on burst edits', async () => {
    const spy = vi.spyOn(client, 'runPipe').mockResolvedValue({
      ok: true,
      value: { outcome: 'ok', result: okResult },
    });

    stopScheduler = startScheduler();

    useEditorStore.getState().setPipeName('Edit 1');
    await vi.advanceTimersByTimeAsync(400);
    useEditorStore.getState().setPipeName('Edit 2');
    await vi.advanceTimersByTimeAsync(400);
    useEditorStore.getState().setPipeName('Edit 3');
    await vi.advanceTimersByTimeAsync(799);
    expect(spy).toHaveBeenCalledTimes(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('spaces runs at least 3 s apart with one trailing run at window end', async () => {
    const spy = vi.spyOn(client, 'runPipe').mockResolvedValue({
      ok: true,
      value: { outcome: 'ok', result: okResult },
    });

    stopScheduler = startScheduler();

    // First edit -> runs at t = 800 ms
    useEditorStore.getState().setPipeName('First');
    await vi.advanceTimersByTimeAsync(800);
    expect(spy).toHaveBeenCalledTimes(1);

    // Edit at t = 1000 ms (200 ms after first run started)
    await vi.advanceTimersByTimeAsync(200);
    useEditorStore.getState().setPipeName('Second');
    await vi.advanceTimersByTimeAsync(200);
    useEditorStore.getState().setPipeName('Third');

    // Debounce elapses at t = 2000 ms, but min spacing requires t = 800 + 3000 = 3800 ms
    await vi.advanceTimersByTimeAsync(2599);
    expect(spy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does not run when livePreview=false or when local problems exist, and ignores layout-only commits', async () => {
    const spy = vi.spyOn(client, 'runPipe').mockResolvedValue({
      ok: true,
      value: { outcome: 'ok', result: okResult },
    });

    stopScheduler = startScheduler();

    // Layout-only commit
    useEditorStore.getState().moveNode('hn', { x: 500, y: 500 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(spy).toHaveBeenCalledTimes(0);

    // Invalid config (limit count = -1)
    useEditorStore.getState().updateConfig('top10', { count: -1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(spy).toHaveBeenCalledTimes(0);

    // Fix config while livePreview is false
    useEditorStore.getState().setLivePreview(false);
    useEditorStore.getState().updateConfig('top10', { count: 5 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it('waits 60 s during cooldown and then re-schedules if result is stale', async () => {
    const spy = vi
      .spyOn(client, 'runPipe')
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'rate_limited',
          message: 'Too many summonings',
          retryAt: Date.now() + 800 + 60_000,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { outcome: 'ok', result: okResult },
      });

    stopScheduler = startScheduler();

    useEditorStore.getState().setPipeName('Rate limit test');
    await vi.advanceTimersByTimeAsync(800);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(useRunStore.getState().phase).toBe('cooldown');

    await vi.advanceTimersByTimeAsync(59_999);
    expect(spy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('backs off network/5xx errors at 2s, 4s, 8s... <= 30s and never retries 4xx', async () => {
    const spy = vi
      .spyOn(client, 'runPipe')
      .mockResolvedValueOnce({
        ok: false,
        error: { kind: 'network', message: 'Offline' },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { kind: 'server', message: '500' },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { outcome: 'ok', result: okResult },
      });

    stopScheduler = startScheduler();

    useEditorStore.getState().setPipeName('Backoff test');
    await vi.advanceTimersByTimeAsync(800);
    expect(spy).toHaveBeenCalledTimes(1);

    // First backoff = 2000 ms, spaced at least 3000 ms from first run -> fires at +3000 ms
    await vi.advanceTimersByTimeAsync(3000);
    expect(spy).toHaveBeenCalledTimes(2);

    // Second backoff = 4000 ms -> fires at +4000 ms
    await vi.advanceTimersByTimeAsync(3999);
    expect(spy).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(3);

    // 4xx rejected error -> never retried automatically
    spy.mockResolvedValueOnce({
      ok: true,
      value: {
        outcome: 'rejected',
        issues: [{ code: 'invalid_regex', message: 'Bad regex', nodeId: 'ai' }],
      },
    });
    await vi.advanceTimersByTimeAsync(3000);
    useEditorStore.getState().setPipeName('422 test');
    await vi.advanceTimersByTimeAsync(800);
    expect(spy).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(spy).toHaveBeenCalledTimes(4);
  });
});
