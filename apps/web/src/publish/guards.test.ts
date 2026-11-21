import { describe, expect, it } from 'vitest';
import created from '../../tests/fixtures/publish/publish-201.json';
import gone from '../../tests/fixtures/publish/error-gone.json';
import limited from '../../tests/fixtures/publish/error-rate-limited.json';
import { isPublishResponse, readErrorBody } from './guards';

describe('isPublishResponse', () => {
  it('accepts the 201 body', () => {
    expect(isPublishResponse(created)).toBe(true);
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['no id', { ...created, id: undefined }],
    ['a short manage key', { ...created, manageKey: '' }],
    ['a missing link', { ...created, links: { page: 'x', json: 'y' } }],
    ['a non-string link', { ...created, links: { ...created.links, rss: 1 } }],
    ['no publishedAt', { ...created, publishedAt: undefined }],
  ])('rejects %s', (_name, value) => {
    expect(isPublishResponse(value)).toBe(false);
  });
});

describe('readErrorBody', () => {
  it('reads the code and the retry time', () => {
    expect(readErrorBody(limited)).toEqual({ code: 'rate_limited', retryAfterSeconds: 60 });
    expect(readErrorBody(gone)).toEqual({ code: 'pipe_gone' });
  });

  it('keeps well-formed issues and drops the rest', () => {
    const body = {
      error: { code: 'invalid_pipe', message: 'x' },
      issues: [{ code: 'cycle', message: 'loop' }, { nope: true }],
    };
    expect(readErrorBody(body)?.issues).toEqual([{ code: 'cycle', message: 'loop' }]);
  });

  it('returns null for anything that is not an error body', () => {
    expect(readErrorBody('x')).toBeNull();
    expect(readErrorBody({ error: {} })).toBeNull();
  });
});
