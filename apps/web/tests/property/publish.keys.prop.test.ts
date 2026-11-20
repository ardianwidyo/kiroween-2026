import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYS_STORAGE_KEY, readKey, saveKey } from '../../src/publish/keys';

const idArb = fc.stringMatching(/^[a-z2-7]{12}$/);
const keyArb = fc.stringMatching(/^[A-Za-z0-9_-]{32}$/);

beforeEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('manage key storage (properties)', () => {
  it('any id -> key map round-trips through saveKey and readKey', () => {
    fc.assert(
      fc.property(fc.dictionary(idArb, keyArb), (entries) => {
        window.localStorage.clear();
        for (const [id, key] of Object.entries(entries)) saveKey(id, key);
        for (const [id, key] of Object.entries(entries)) expect(readKey(id)).toBe(key);
      }),
    );
  });

  it('any stored text never makes a read throw', () => {
    fc.assert(
      fc.property(fc.string(), idArb, (text, id) => {
        window.localStorage.setItem(KEYS_STORAGE_KEY, text);
        expect(() => readKey(id)).not.toThrow();
      }),
    );
  });

  it('a localStorage that throws never makes saveKey or readKey throw', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    fc.assert(
      fc.property(idArb, keyArb, (id, key) => {
        expect(saveKey(id, key)).toEqual({ keyKept: false });
        expect(readKey(id)).toBeNull();
      }),
    );
  });
});
