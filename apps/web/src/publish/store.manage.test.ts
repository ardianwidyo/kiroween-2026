import { describe, expect, it } from 'vitest';
import created from '../../tests/fixtures/publish/publish-201.json';
import type { PublishResponse } from './guards';
import { initialState, reduce, type PublishState } from './store';

const links = (created as PublishResponse).links;
const error = { kind: 'invalid_key', message: 'That key does not open this pipe.' } as const;

describe('publish machine: update and unpublish', () => {
  it('idle -> updating -> managing (updated)', () => {
    const updating = reduce(initialState, { type: 'update', publishId: 1 });
    expect(updating).toEqual({ phase: 'updating', publishId: 1 });
    expect(reduce(updating, { type: 'updated', publishId: 1, links })).toEqual({
      phase: 'managing',
      links,
      updated: true,
    });
  });

  it('idle -> unpublishing -> idle', () => {
    const unpublishing = reduce(initialState, { type: 'unpublish', publishId: 1 });
    expect(unpublishing).toEqual({ phase: 'unpublishing', publishId: 1 });
    expect(reduce(unpublishing, { type: 'unpublished', publishId: 1 })).toEqual(initialState);
  });

  it('a failure during update or unpublish ends in failed', () => {
    expect(
      reduce({ phase: 'updating', publishId: 3 }, { type: 'failed', publishId: 3, error }),
    ).toEqual({ phase: 'failed', error });
    expect(
      reduce({ phase: 'unpublishing', publishId: 3 }, { type: 'failed', publishId: 3, error }),
    ).toEqual({ phase: 'failed', error });
  });

  it('ignores a result for an older request', () => {
    const updating: PublishState = { phase: 'updating', publishId: 2 };
    expect(reduce(updating, { type: 'updated', publishId: 1, links })).toBe(updating);
    expect(reduce(updating, { type: 'failed', publishId: 1, error })).toBe(updating);
    const unpublishing: PublishState = { phase: 'unpublishing', publishId: 2 };
    expect(reduce(unpublishing, { type: 'unpublished', publishId: 1 })).toBe(unpublishing);
  });

  it('a result of the wrong kind changes nothing', () => {
    const updating: PublishState = { phase: 'updating', publishId: 1 };
    expect(reduce(updating, { type: 'unpublished', publishId: 1 })).toBe(updating);
  });

  it('does not start a second request while one is going on', () => {
    const busy: PublishState = { phase: 'updating', publishId: 1 };
    expect(reduce(busy, { type: 'unpublish', publishId: 2 })).toBe(busy);
    expect(reduce(busy, { type: 'update', publishId: 2 })).toBe(busy);
    expect(reduce(busy, { type: 'submit', publishId: 2 })).toBe(busy);
  });

  it('links arrive only from idle, so they never replace a result on screen', () => {
    expect(reduce(initialState, { type: 'links', links })).toEqual({
      phase: 'managing',
      links,
      updated: false,
    });
    const failed: PublishState = { phase: 'failed', error };
    expect(reduce(failed, { type: 'links', links })).toBe(failed);
  });

  it('a failed update can be tried again', () => {
    const failed: PublishState = { phase: 'failed', error };
    expect(reduce(failed, { type: 'update', publishId: 4 })).toEqual({
      phase: 'updating',
      publishId: 4,
    });
  });
});
