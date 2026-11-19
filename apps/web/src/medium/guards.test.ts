import { describe, expect, it } from 'vitest';
import statusAvailable from '../../tests/fixtures/medium/status-available.json';
import statusUnavailable from '../../tests/fixtures/medium/status-unavailable.json';
import summonDeclined from '../../tests/fixtures/medium/summon-declined.json';
import summonFailed from '../../tests/fixtures/medium/summon-failed.json';
import summonPipe from '../../tests/fixtures/medium/summon-pipe.json';
import summonSaved from '../../tests/fixtures/medium/summon-saved.json';
import { isMediumStatus, isSummonResponse } from './guards';

describe('isSummonResponse', () => {
  it('accepts the three outcomes', () => {
    expect(isSummonResponse(summonPipe)).toBe(true);
    expect(isSummonResponse(summonSaved)).toBe(true);
    expect(isSummonResponse(summonDeclined)).toBe(true);
    expect(isSummonResponse(summonFailed)).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'pipe'],
    ['an unknown outcome', { outcome: 'poem' }],
    ['a pipe without a pipe object', { ...summonPipe, pipe: 'nope' }],
    ['a pipe with an empty name', { ...summonPipe, name: '' }],
    ['a pipe without a description', { ...summonPipe, description: undefined }],
    ['sources that are not a list', { ...summonPipe, sources: 'hn' }],
    ['a source with a bad origin', { ...summonPipe, sources: [{ nodeId: 'hn', origin: 'guess' }] }],
    ['leftOut with a non-string', { ...summonPipe, leftOut: [1] }],
    ['attempts of 3', { ...summonPipe, attempts: 3 }],
    ['a non-boolean savedAnswer', { ...summonPipe, savedAnswer: 'yes' }],
    ['a decline without a reason', { outcome: 'declined', attempts: 1 }],
    ['a failure of an unknown kind', { ...summonFailed, kind: 'whatever' }],
    ['a failure without a message', { ...summonFailed, message: 5 }],
  ])('rejects %s', (_name, value) => {
    expect(isSummonResponse(value)).toBe(false);
  });
});

describe('isMediumStatus', () => {
  it('accepts an available and an unavailable status', () => {
    expect(isMediumStatus(statusAvailable)).toBe(true);
    expect(isMediumStatus(statusUnavailable)).toBe(true);
    expect(isMediumStatus({ ...statusAvailable, reason: 'resting' })).toBe(true);
    expect(isMediumStatus({ ...statusAvailable, reason: 'unreachable' })).toBe(true);
  });

  it.each([
    ['null', null],
    ['an unknown reason', { ...statusAvailable, reason: 'sleepy' }],
    ['a non-boolean available', { ...statusAvailable, available: 'yes' }],
    ['a missing limit', { ...statusAvailable, maxRequestLength: undefined }],
    ['examples that are not a list', { ...statusAvailable, examples: 3 }],
    ['an example without a request', { ...statusAvailable, examples: [{ id: 'a' }] }],
  ])('rejects %s', (_name, value) => {
    expect(isMediumStatus(value)).toBe(false);
  });
});
