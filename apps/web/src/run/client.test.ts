import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import graveyardOk from '../../tests/fixtures/run/graveyard-ok.json';
import { getPipe, listPipes, runPipe } from './client';
import type { Pipe } from '../pipe/schema';

const examplePipe = graveyard as unknown as Pipe;

describe('API client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  it('handles 200 run response -> ok and sends {pipe} body (never {pipeId})', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(graveyardOk), { status: 200 }));
    const res = await runPipe(examplePipe);
    expect(res.ok).toBe(true);
    if (res.ok && res.value.outcome === 'ok') {
      expect(res.value.result.output).toHaveLength(2);
    }
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe('/api/pipes/run');
    const body = JSON.parse(call?.[1]?.body as string) as Record<string, unknown>;
    expect(body).toHaveProperty('pipe');
    expect(body).not.toHaveProperty('pipeId');
  });

  it('maps 422 invalid_pipe -> rejected with issues, and other 422 -> server error', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'invalid_pipe', message: 'Invalid pipe' },
          issues: [{ code: 'cycle', message: 'Loop', nodeId: 'm' }],
        }),
        { status: 422 },
      ),
    );
    const res1 = await runPipe(examplePipe);
    expect(res1).toEqual({
      ok: true,
      value: {
        outcome: 'rejected',
        issues: [{ code: 'cycle', message: 'Loop', nodeId: 'm' }],
      },
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'other_422', message: 'Unreadable' },
        }),
        { status: 422 },
      ),
    );
    const res2 = await runPipe(examplePipe);
    expect(res2).toEqual({
      ok: false,
      error: {
        kind: 'server',
        message: 'The pipe could not be read',
      },
    });
  });

  it('maps 404, 413, 429, and 5xx to their typed ServiceError outcomes', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'not_found', message: 'Missing' } }), {
        status: 404,
      }),
    );
    const r404 = await getPipe('missing');
    expect(r404).toEqual({
      ok: false,
      error: { kind: 'not_found', message: 'That example has vanished' },
    });

    fetchMock.mockResolvedValueOnce(new Response('Too large', { status: 413 }));
    const r413 = await runPipe(examplePipe);
    expect(r413).toEqual({
      ok: false,
      error: {
        kind: 'too_large',
        message: 'This pipe is too heavy to summon — remove some nodes',
      },
    });

    const now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    fetchMock.mockResolvedValueOnce(new Response('Rate limit', { status: 429 }));
    const r429 = await runPipe(examplePipe);
    expect(r429).toEqual({
      ok: false,
      error: {
        kind: 'rate_limited',
        message: 'Too many summonings',
        retryAt: now + 60_000,
      },
    });

    fetchMock.mockResolvedValueOnce(new Response('Internal error', { status: 502 }));
    const r502 = await runPipe(examplePipe);
    expect(r502).toEqual({
      ok: false,
      error: {
        kind: 'server',
        message: 'The spirits are restless — try again in a moment',
      },
    });
  });

  it('maps network failure -> network and invalid body -> bad_response', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const rNet = await runPipe(examplePipe);
    expect(rNet).toEqual({
      ok: false,
      error: {
        kind: 'network',
        message: "Can't reach the other side — check your connection",
      },
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ wrong: true }), { status: 200 }));
    const rBad = await listPipes();
    expect(rBad).toEqual({
      ok: false,
      error: {
        kind: 'bad_response',
        message: 'The spirits are restless — try again in a moment',
      },
    });
  });

  it('aborts the request after 35 s', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const promise = runPipe(examplePipe);
    await vi.advanceTimersByTimeAsync(35_000);
    const res = await promise;
    expect(res).toEqual({
      ok: false,
      error: {
        kind: 'network',
        message: "Can't reach the other side — check your connection",
      },
    });
  });
});
