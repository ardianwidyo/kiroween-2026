import { afterEach, describe, expect, it, vi } from 'vitest';
import published from '../../tests/fixtures/publish/published-get.json';
import shareRun from '../../tests/fixtures/publish/share-run.json';
import gone from '../../tests/fixtures/publish/error-gone.json';
import limited from '../../tests/fixtures/publish/error-rate-limited.json';
import { getPublished, runPublished } from './client';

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

describe('getPublished()', () => {
  it('maps a 200 to the published pipe and asks for the right address', async () => {
    reply(200, published);
    const result = await getPublished('a2b3c4d5e6f7');
    expect(result).toEqual({ ok: true, value: published });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/published/a2b3c4d5e6f7');
    expect(init.method).toBe('GET');
  });

  it('maps a 404 to gone', async () => {
    reply(404, gone);
    expect(await getPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'gone', message: 'This pipe has been laid to rest.' },
    });
  });

  it('maps a 429, a 503, an offline fetch and a wrong shape', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(2_000_000);
    reply(429, limited);
    expect(await getPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'rate_limited', retryAt: 2_060_000 },
    });
    reply(503, { error: { code: 'store_unavailable', message: 'x' } });
    expect(await getPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'store_unavailable' },
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await getPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'network' },
    });
    reply(200, { id: 'x' });
    expect(await getPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'bad_response' },
    });
  });
});

describe('runPublished()', () => {
  it('maps a 200 to the shared run and posts with no body', async () => {
    reply(200, shareRun);
    const result = await runPublished('a2b3c4d5e6f7');
    expect(result).toEqual({ ok: true, value: shareRun });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/published/a2b3c4d5e6f7/run');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
  });

  it('maps a 404 to gone and a 429 to a wait about runs', async () => {
    reply(404, gone);
    expect(await runPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'gone' },
    });
    reply(429, limited);
    const limit = await runPublished('a2b3c4d5e6f7');
    expect(limit).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
    if (!limit.ok)
      expect(limit.error.message).toMatch(/^Too many runs\. Try again in 60 seconds\.$/);
  });

  it('maps a 503 and an offline fetch', async () => {
    reply(503, { error: { code: 'store_unavailable', message: 'x' } });
    expect(await runPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'store_unavailable' },
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await runPublished('a2b3c4d5e6f7')).toMatchObject({
      ok: false,
      error: { kind: 'network' },
    });
  });
});
