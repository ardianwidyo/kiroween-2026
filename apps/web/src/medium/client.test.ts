import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import statusAvailable from '../../tests/fixtures/medium/status-available.json';
import summonDeclined from '../../tests/fixtures/medium/summon-declined.json';
import summonFailed from '../../tests/fixtures/medium/summon-failed.json';
import summonPipe from '../../tests/fixtures/medium/summon-pipe.json';
import { getMediumStatus, summon } from './client';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

describe('medium client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  it('posts the request and example id, and returns the three outcomes', async () => {
    fetchMock.mockResolvedValueOnce(json(summonPipe));
    const res = await summon({ request: 'hello', exampleId: 'ai-tech-news' });

    expect(res.ok && res.value.outcome).toBe('pipe');
    const call = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('/api/medium/summon');
    expect(JSON.parse(call[1].body as string)).toEqual({
      request: 'hello',
      exampleId: 'ai-tech-news',
    });

    fetchMock.mockResolvedValueOnce(json(summonDeclined));
    const declined = await summon({ request: 'poem', exampleId: null });
    expect(declined.ok && declined.value.outcome).toBe('declined');

    fetchMock.mockResolvedValueOnce(json(summonFailed));
    const failed = await summon({ request: 'x', exampleId: null });
    expect(failed.ok && failed.value.outcome).toBe('failed');
  });

  it.each([
    [504, { error: { code: 'medium_timeout', message: 'x' } }, 'timeout'],
    [502, { error: { code: 'medium_error', message: 'x' } }, 'provider'],
    [
      503,
      { error: { code: 'medium_unavailable', message: 'x' }, reason: 'resting' },
      'unavailable',
    ],
    [422, { error: { code: 'invalid_request', message: 'x' } }, 'invalid'],
    [500, { error: { code: 'internal', message: 'x' } }, 'server'],
  ])('maps HTTP %i to the %s kind', async (status, body, kind) => {
    fetchMock.mockResolvedValueOnce(json(body, status));
    const res = await summon({ request: 'x', exampleId: null });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.kind).toBe(kind);
  });

  it('keeps the reason of an unavailable medium and uses a haunted message', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'medium_unavailable', message: 'x' }, reason: 'unreachable' }, 503),
    );
    const res = await summon({ request: 'x', exampleId: null });

    expect(!res.ok && res.error.reason).toBe('unreachable');
    expect(!res.ok && res.error.message).toContain('The example séances still work');
  });

  it('turns a 429 into a retry time from retryAfterSeconds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'rate_limited', message: 'x' }, retryAfterSeconds: 40 }, 429),
    );
    const res = await summon({ request: 'x', exampleId: null });

    expect(!res.ok && res.error.kind).toBe('rate_limited');
    expect(!res.ok && res.error.retryAt).toBe(Date.now() + 40_000);
  });

  it('defaults the wait to 60 seconds when the server does not say', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
    fetchMock.mockResolvedValueOnce(json({ error: { code: 'rate_limited', message: 'x' } }, 429));
    const res = await summon({ request: 'x', exampleId: null });

    expect(!res.ok && res.error.retryAt).toBe(Date.now() + 60_000);
  });

  it('reports a network failure, a bad body and a bad shape', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    const offline = await summon({ request: 'x', exampleId: null });
    expect(!offline.ok && offline.error.kind).toBe('network');

    fetchMock.mockResolvedValueOnce(new Response('not json', { status: 200 }));
    const garbled = await summon({ request: 'x', exampleId: null });
    expect(!garbled.ok && garbled.error.kind).toBe('bad_response');

    fetchMock.mockResolvedValueOnce(json({ outcome: 'poem' }));
    const odd = await summon({ request: 'x', exampleId: null });
    expect(!odd.ok && odd.error.kind).toBe('bad_response');
  });

  it('aborts when the caller aborts, and reports it as aborted', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const controller = new AbortController();
    const pending = summon({ request: 'x', exampleId: null }, controller.signal);
    controller.abort();

    const res = await pending;
    expect(!res.ok && res.error.kind).toBe('aborted');
  });

  it('gives up after 35 seconds as a timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const pending = summon({ request: 'x', exampleId: null });
    await vi.advanceTimersByTimeAsync(35_001);

    const res = await pending;
    expect(!res.ok && res.error.kind).toBe('timeout');
  });

  it('loads the status', async () => {
    fetchMock.mockResolvedValueOnce(json(statusAvailable));
    const res = await getMediumStatus();

    expect(res.ok && res.value.examples.length).toBeGreaterThan(0);
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('/api/medium/status');
  });

  it('rejects a status of the wrong shape', async () => {
    fetchMock.mockResolvedValueOnce(json({ available: 'maybe' }));
    const res = await getMediumStatus();

    expect(!res.ok && res.error.kind).toBe('bad_response');
  });
});
