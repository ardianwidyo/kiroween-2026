import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetKey, KEYS_STORAGE_KEY, readKey, saveKey } from './keys';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('manage keys in browser storage', () => {
  it('stores a key and reads it back', () => {
    expect(saveKey('a2b3c4d5e6f7', 'secret-key', '2026-11-19T10:00:00Z')).toEqual({
      keyKept: true,
    });
    expect(readKey('a2b3c4d5e6f7')).toBe('secret-key');
    expect(readKey('zzzzzzzzzzzz')).toBeNull();
  });

  it('keeps the keys of other pipes', () => {
    saveKey('a2b3c4d5e6f7', 'one');
    saveKey('b2b3c4d5e6f7', 'two');
    forgetKey('a2b3c4d5e6f7');
    expect(readKey('a2b3c4d5e6f7')).toBeNull();
    expect(readKey('b2b3c4d5e6f7')).toBe('two');
  });

  it.each(['not json', '[]', 'null', '{"a2b3c4d5e6f7":{"manageKey":3}}', '"text"'])(
    'ignores malformed stored text %s',
    (text) => {
      window.localStorage.setItem(KEYS_STORAGE_KEY, text);
      expect(readKey('a2b3c4d5e6f7')).toBeNull();
      expect(saveKey('a2b3c4d5e6f7', 'fresh')).toEqual({ keyKept: true });
      expect(readKey('a2b3c4d5e6f7')).toBe('fresh');
    },
  );

  it('reports keyKept false and never throws when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(saveKey('a2b3c4d5e6f7', 'k')).toEqual({ keyKept: false });
    expect(readKey('a2b3c4d5e6f7')).toBeNull();
    expect(() => {
      forgetKey('a2b3c4d5e6f7');
    }).not.toThrow();
  });
});
