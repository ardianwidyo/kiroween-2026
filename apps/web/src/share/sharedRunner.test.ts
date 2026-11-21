import { beforeEach, describe, expect, it, vi } from 'vitest';
import shareRun from '../../tests/fixtures/publish/share-run.json';
import * as client from '../publish/client';
import type { SharedRun } from '../publish/guards';
import { useRunStore } from '../run/store';
import { resetSharedRunnerForTests, runShared, useSharedRunStore } from './sharedRunner';

vi.mock('../publish/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../publish/client')>();
  return { ...actual, runPublished: vi.fn() };
});

const runMock = vi.mocked(client.runPublished);
const shared = shareRun as unknown as SharedRun;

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

beforeEach(() => {
  runMock.mockReset();
  useRunStore.getState().reset();
  resetSharedRunnerForTests();
});

describe('runShared', () => {
  it('fills the run store with the shape the editor display expects and keeps the age', async () => {
    runMock.mockResolvedValue({ ok: true, value: shared });

    expect(await runShared('a2b3c4d5e6f7')).toBeNull();

    const state = useRunStore.getState();
    expect(state.phase).toBe('done');
    expect(state.result?.output).toHaveLength(2);
    expect(state.result?.nodes['hn']?.status).toBe('success');
    expect(useSharedRunStore.getState().info).toEqual({
      producedAt: shared.producedAt,
      ageSeconds: 42,
    });
  });

  it('is latest-wins: an older run that finishes late changes nothing', async () => {
    const first = deferred<Awaited<ReturnType<typeof client.runPublished>>>();
    runMock.mockImplementationOnce(() => first.promise);
    runMock.mockResolvedValueOnce({ ok: true, value: { ...shared, ageSeconds: 7 } });

    const older = runShared('a2b3c4d5e6f7');
    await runShared('a2b3c4d5e6f7');
    first.resolve({ ok: true, value: { ...shared, ageSeconds: 99 } });
    await older;

    expect(useSharedRunStore.getState().info?.ageSeconds).toBe(7);
  });

  it('puts a rate limit into the cooldown phase and returns the error', async () => {
    runMock.mockResolvedValue({
      ok: false,
      error: {
        kind: 'rate_limited',
        message: 'Too many runs. Try again in 60 seconds.',
        retryAt: 5,
      },
    });

    const error = await runShared('a2b3c4d5e6f7');

    expect(error?.kind).toBe('rate_limited');
    expect(useRunStore.getState().phase).toBe('cooldown');
  });

  it('puts any other failure into the failed phase and returns the error', async () => {
    runMock.mockResolvedValue({
      ok: false,
      error: { kind: 'gone', message: 'This pipe has been laid to rest.' },
    });

    const error = await runShared('a2b3c4d5e6f7');

    expect(error?.kind).toBe('gone');
    expect(useRunStore.getState().phase).toBe('failed');
  });
});
