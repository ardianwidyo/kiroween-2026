import { describe, expect, it } from 'vitest';
import summonPipe from '../../tests/fixtures/medium/summon-pipe.json';
import type { SummonedPipe } from './guards';
import { initialState, reduce, type SummonEvent, type SummonState } from './machine';

const pipe = summonPipe as unknown as SummonedPipe;
const submit = (summonId = 1): SummonEvent => ({
  type: 'submit',
  summonId,
  request: 'make a pipe',
  exampleId: null,
});

function run(events: readonly SummonEvent[], from: SummonState = initialState): SummonState {
  return events.reduce(reduce, from);
}

describe('summon machine', () => {
  it('starts idle', () => {
    expect(initialState).toEqual({ phase: 'idle' });
  });

  it('goes idle -> summoning -> placed when there is no work to lose', () => {
    const summoning = run([submit(1)]);
    expect(summoning).toMatchObject({ phase: 'summoning', summonId: 1 });

    const placed = reduce(summoning, {
      type: 'pipe',
      summonId: 1,
      result: pipe,
      hasWorkToLose: false,
    });
    expect(placed).toEqual({ phase: 'placed', result: pipe });
  });

  it('asks first when there is work to lose, then places or discards', () => {
    const confirming = run([
      submit(1),
      { type: 'pipe', summonId: 1, result: pipe, hasWorkToLose: true },
    ]);
    expect(confirming).toEqual({ phase: 'confirming', summonId: 1, result: pipe });

    expect(reduce(confirming, { type: 'confirm' })).toEqual({ phase: 'placed', result: pipe });
    expect(reduce(confirming, { type: 'decline' })).toEqual({ phase: 'idle' });
  });

  it('goes summoning -> declined and summoning -> failed', () => {
    const declined = run([submit(1), { type: 'declined', summonId: 1, reason: 'Only pipes.' }]);
    expect(declined).toEqual({ phase: 'declined', reason: 'Only pipes.' });

    const error = { kind: 'timeout', message: 'Silent.' } as const;
    const failed = run([submit(1), { type: 'failed', summonId: 1, error }]);
    expect(failed).toEqual({ phase: 'failed', error });
  });

  it('cancel returns to idle', () => {
    expect(run([submit(1), { type: 'cancel' }])).toEqual({ phase: 'idle' });
  });

  it('ignores any result whose summon id is not the current one', () => {
    const afterCancel = run([submit(1), { type: 'cancel' }]);
    const late = reduce(afterCancel, {
      type: 'pipe',
      summonId: 1,
      result: pipe,
      hasWorkToLose: false,
    });
    expect(late).toEqual({ phase: 'idle' });

    const second = run([submit(1), { type: 'cancel' }, submit(2)]);
    for (const event of [
      { type: 'pipe', summonId: 1, result: pipe, hasWorkToLose: false },
      { type: 'declined', summonId: 1, reason: 'x' },
      { type: 'failed', summonId: 1, error: { kind: 'timeout', message: 'x' } },
    ] as const) {
      expect(reduce(second, event)).toBe(second);
    }
  });

  it('refuses a second submit while summoning or confirming', () => {
    const summoning = run([submit(1)]);
    expect(reduce(summoning, submit(2))).toBe(summoning);

    const confirming = run([
      submit(1),
      { type: 'pipe', summonId: 1, result: pipe, hasWorkToLose: true },
    ]);
    expect(reduce(confirming, submit(2))).toBe(confirming);
  });

  it('allows a new submit after any finished outcome', () => {
    const placed = run([
      submit(1),
      { type: 'pipe', summonId: 1, result: pipe, hasWorkToLose: false },
    ]);
    expect(reduce(placed, submit(2))).toMatchObject({ phase: 'summoning', summonId: 2 });
  });

  it('reset clears a finished outcome but not a summon in progress', () => {
    const declined = run([submit(1), { type: 'declined', summonId: 1, reason: 'x' }]);
    expect(reduce(declined, { type: 'reset' })).toEqual({ phase: 'idle' });

    const summoning = run([submit(1)]);
    expect(reduce(summoning, { type: 'reset' })).toBe(summoning);
  });

  it('ignores confirm and decline outside confirming', () => {
    expect(reduce(initialState, { type: 'confirm' })).toBe(initialState);
    expect(reduce(initialState, { type: 'decline' })).toBe(initialState);
  });
});
