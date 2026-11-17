import { beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import graveyardOk from '../../tests/fixtures/run/graveyard-ok.json';
import { createEmptyPipe, useEditorStore } from '../editor/store';
import { useRunStore } from './store';
import * as client from './client';
import { resetRunnerForTests, runOnce } from './runner';
import type { Pipe } from '../pipe/schema';
import type { RunResult } from './guards';

const examplePipe = graveyard as unknown as Pipe;
const okResult = graveyardOk as unknown as RunResult;

describe('runOnce', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetRunnerForTests();
    useRunStore.getState().reset();
    useEditorStore.getState().replaceDocument({ pipe: examplePipe, layout: {} });
  });

  it('reads editorStore.pipe and previewRevision, sets phase=done, result, and resultRevision on ok', async () => {
    const runPipeSpy = vi.spyOn(client, 'runPipe').mockResolvedValueOnce({
      ok: true,
      value: { outcome: 'ok', result: okResult },
    });

    const rev = useEditorStore.getState().previewRevision;
    await runOnce();

    expect(runPipeSpy).toHaveBeenCalledTimes(1);
    const runState = useRunStore.getState();
    expect(runState.phase).toBe('done');
    expect(runState.result).toEqual(okResult);
    expect(runState.resultRevision).toBe(rev);
  });

  it('aborts an in-flight request when a new runOnce starts', async () => {
    let firstSignal: AbortSignal | undefined;
    vi.spyOn(client, 'runPipe')
      .mockImplementationOnce((_pipe, signal) => {
        firstSignal = signal;
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve({ ok: true, value: { outcome: 'ok', result: okResult } });
          }, 100);
        });
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { outcome: 'ok', result: okResult },
      });

    const p1 = runOnce();
    const p2 = runOnce();
    expect(firstSignal?.aborted).toBe(true);
    await Promise.all([p1, p2]);
  });

  it('causes no state change when response revision !== current previewRevision', async () => {
    let resolveRun!: (v: client.Result<client.RunOutcome, client.ServiceError>) => void;
    vi.spyOn(client, 'runPipe').mockImplementationOnce(() => {
      return new Promise((resolve) => {
        resolveRun = resolve;
      });
    });

    const runPromise = runOnce();
    // Commit a new pipe change before the response arrives
    const curr = useEditorStore.getState();
    curr.commit(
      { pipe: { ...curr.pipe, name: 'Newer Revision' }, layout: curr.layout },
      { pipeChanged: true },
    );

    const stateBeforeResponse = useRunStore.getState();
    resolveRun({ ok: true, value: { outcome: 'ok', result: okResult } });
    await runPromise;

    const stateAfterResponse = useRunStore.getState();
    expect(stateAfterResponse.result).toBe(stateBeforeResponse.result);
    expect(stateAfterResponse.resultRevision).toBe(stateBeforeResponse.resultRevision);
  });

  it('maps outcomes to rejected, failed, and cooldown phases', async () => {
    vi.spyOn(client, 'runPipe').mockResolvedValueOnce({
      ok: true,
      value: {
        outcome: 'rejected',
        issues: [{ code: 'cycle', message: 'Loop', nodeId: 'm' }],
      },
    });
    await runOnce();
    expect(useRunStore.getState().phase).toBe('rejected');
    expect(useRunStore.getState().serviceIssues).toEqual([
      { code: 'cycle', message: 'Loop', nodeId: 'm' },
    ]);

    vi.spyOn(client, 'runPipe').mockResolvedValueOnce({
      ok: false,
      error: { kind: 'server', message: 'The spirits are restless — try again in a moment' },
    });
    await runOnce();
    expect(useRunStore.getState().phase).toBe('failed');

    vi.spyOn(client, 'runPipe').mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'rate_limited',
        message: 'Too many summonings',
        retryAt: Date.now() + 60_000,
      },
    });
    await runOnce();
    expect(useRunStore.getState().phase).toBe('cooldown');

    const empty = createEmptyPipe();
    useEditorStore.getState().replaceDocument({ pipe: empty, layout: {} });
  });
});
