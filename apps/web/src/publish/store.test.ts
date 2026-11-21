import { describe, expect, it } from 'vitest';
import created from '../../tests/fixtures/publish/publish-201.json';
import type { PublishResponse } from './guards';
import { initialState, reduce, type PublishState } from './store';

const response = created as PublishResponse;
const error = { kind: 'network', message: 'The service cannot be reached.' } as const;

describe('publish machine', () => {
  it('goes idle -> publishing -> published', () => {
    const publishing = reduce(initialState, { type: 'submit', publishId: 1 });
    expect(publishing).toEqual({ phase: 'publishing', publishId: 1 });
    const done = reduce(publishing, {
      type: 'done',
      publishId: 1,
      result: response,
      keyKept: true,
    });
    expect(done).toEqual({ phase: 'published', result: response, keyKept: true });
  });

  it('goes publishing -> failed and can be retried', () => {
    const failed = reduce(
      { phase: 'publishing', publishId: 1 },
      { type: 'failed', publishId: 1, error },
    );
    expect(failed).toEqual({ phase: 'failed', error });
    expect(reduce(failed, { type: 'submit', publishId: 2 })).toEqual({
      phase: 'publishing',
      publishId: 2,
    });
  });

  it('ignores a result for an older publishId', () => {
    const current: PublishState = { phase: 'publishing', publishId: 2 };
    expect(reduce(current, { type: 'done', publishId: 1, result: response, keyKept: true })).toBe(
      current,
    );
    expect(reduce(current, { type: 'failed', publishId: 1, error })).toBe(current);
  });

  it('ignores a second submit while publishing', () => {
    const current: PublishState = { phase: 'publishing', publishId: 1 };
    expect(reduce(current, { type: 'submit', publishId: 2 })).toBe(current);
  });

  it('reset leaves publishing alone and clears anything else', () => {
    const publishing: PublishState = { phase: 'publishing', publishId: 1 };
    expect(reduce(publishing, { type: 'reset' })).toBe(publishing);
    expect(reduce({ phase: 'failed', error }, { type: 'reset' })).toEqual(initialState);
  });
});
