import { afterEach, describe, expect, it, vi } from 'vitest';
import published from '../../tests/fixtures/publish/published-get.json';
import { createEmptyPipe } from '../editor/store';
import { unpublish, updatePublished } from './client';

const ID = 'a2b3c4d5e6f7';
const KEY = 'k'.repeat(32);
const WRONG = {
  error: { code: 'invalid_manage_key', message: 'That key does not open this pipe.' },
};

function reply(status: number, body?: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('updatePublished()', () => {
  it('PUTs the pipe with the key only in the X-Manage-Key header', async () => {
    reply(200, published);
    const pipe = createEmptyPipe();

    const result = await updatePublished(ID, pipe, KEY);

    expect(result).toEqual({ ok: true, value: published });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/published/${ID}`);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>)['X-Manage-Key']).toBe(KEY);
    expect(init.body).not.toContain(KEY);
    expect(JSON.parse(init.body as string)).toEqual({ pipe });
    expect(url).not.toContain(KEY);
  });

  it('maps a 401 to invalid_key with the plain message', async () => {
    reply(401, WRONG);
    expect(await updatePublished(ID, createEmptyPipe(), KEY)).toMatchObject({
      ok: false,
      error: { kind: 'invalid_key', message: 'That key does not open this pipe.' },
    });
  });

  it('maps a 422 to refused with the issues, a 429 to a wait and a 503', async () => {
    reply(422, {
      error: { code: 'invalid_pipe', message: 'x' },
      issues: [{ code: 'cycle', message: 'A loop' }],
    });
    expect(await updatePublished(ID, createEmptyPipe(), KEY)).toMatchObject({
      ok: false,
      error: { kind: 'refused', message: 'The service refused this pipe: A loop' },
    });
    reply(429, { error: { code: 'rate_limited', message: 'x' }, retryAfterSeconds: 30 });
    const limited = await updatePublished(ID, createEmptyPipe(), KEY);
    expect(limited).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
    reply(503, { error: { code: 'store_unavailable', message: 'x' } });
    expect(await updatePublished(ID, createEmptyPipe(), KEY)).toMatchObject({
      ok: false,
      error: { kind: 'store_unavailable' },
    });
  });
});

describe('unpublish()', () => {
  it('DELETEs with the key in the header and accepts a 204 with no body', async () => {
    reply(204);

    const result = await unpublish(ID, KEY);

    expect(result).toEqual({ ok: true, value: undefined });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/published/${ID}`);
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>)['X-Manage-Key']).toBe(KEY);
    expect(init.body).toBeUndefined();
  });

  it('maps a 401 to invalid_key and an offline fetch to network', async () => {
    reply(401, WRONG);
    expect(await unpublish(ID, KEY)).toMatchObject({ ok: false, error: { kind: 'invalid_key' } });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await unpublish(ID, KEY)).toMatchObject({ ok: false, error: { kind: 'network' } });
  });
});
