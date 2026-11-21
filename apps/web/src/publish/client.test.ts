import { afterEach, describe, expect, it, vi } from 'vitest';
import created from '../../tests/fixtures/publish/publish-201.json';
import limited from '../../tests/fixtures/publish/error-rate-limited.json';
import { createEmptyPipe } from '../editor/store';
import { publish } from './client';

const pipe = createEmptyPipe();

function reply(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('publish()', () => {
  it('maps a 201 to the response and posts only the pipe', async () => {
    reply(201, created);
    const result = await publish(pipe);
    expect(result).toEqual({ ok: true, value: created });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/published');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ pipe });
  });

  it('maps a 422 to refused with the issues', async () => {
    reply(422, {
      error: { code: 'invalid_pipe', message: 'cursed' },
      issues: [{ code: 'cycle', message: 'A loop' }],
    });
    const result = await publish(pipe);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('refused');
    expect(result.error.issues).toEqual([{ code: 'cycle', message: 'A loop' }]);
    expect(result.error.message).toBe('The service refused this pipe: A loop');
  });

  it('maps a 413 to too_large', async () => {
    reply(413, { error: { code: 'payload_too_large', message: 'x' } });
    const result = await publish(pipe);
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'too_large',
        message: 'This pipe is too heavy to publish. Remove some nodes.',
      },
    });
  });

  it('maps a 429 to rate_limited with a retry time', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    reply(429, limited);
    const result = await publish(pipe);
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'rate_limited', retryAt: 1_060_000 },
    });
  });

  it('maps a 503 to store_unavailable', async () => {
    reply(503, { error: { code: 'store_unavailable', message: 'x' } });
    const result = await publish(pipe);
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'store_unavailable',
        message: 'The crypt is unreachable. Try again in a few minutes.',
      },
    });
  });

  it('maps an offline fetch to network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const result = await publish(pipe);
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'network', message: 'The service cannot be reached.' },
    });
  });

  it('maps a 201 with a wrong shape to bad_response', async () => {
    reply(201, { id: 'x' });
    const result = await publish(pipe);
    expect(result).toMatchObject({ ok: false, error: { kind: 'bad_response' } });
  });

  it('maps a caller abort to aborted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
        });
      }),
    );
    const controller = new AbortController();
    const pending = publish(pipe, controller.signal);
    controller.abort();
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'aborted' } });
  });
});
