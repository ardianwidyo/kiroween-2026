import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fc } from './fc.config';
import summonPipe from '../fixtures/medium/summon-pipe.json';
import { createEmptyPipe, useEditorStore } from '../../src/editor/store';
import { autoLayout } from '../../src/editor/layout';
import * as client from '../../src/medium/client';
import { initialState } from '../../src/medium/machine';
import type { SummonedPipe } from '../../src/medium/guards';
import { useMediumStore } from '../../src/medium/store';
import {
  cancelSummon,
  confirmPlacement,
  declinePlacement,
  resetSummon,
  submitSummon,
} from '../../src/medium/useSummon';
import { useRunStore } from '../../src/run/store';

vi.mock('../../src/medium/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/medium/client')>();
  return { ...actual, summon: vi.fn() };
});

type Op =
  | { readonly kind: 'submit' }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'resolve'; readonly pick: number }
  | { readonly kind: 'confirm' }
  | { readonly kind: 'decline' }
  | { readonly kind: 'reset' }
  | { readonly kind: 'edit' };

const ops = fc.array(
  fc.oneof(
    fc.constant<Op>({ kind: 'submit' }),
    fc.constant<Op>({ kind: 'cancel' }),
    fc.nat(5).map((pick): Op => ({ kind: 'resolve', pick })),
    fc.constant<Op>({ kind: 'confirm' }),
    fc.constant<Op>({ kind: 'decline' }),
    fc.constant<Op>({ kind: 'reset' }),
    fc.constant<Op>({ kind: 'edit' }),
  ),
  { minLength: 1, maxLength: 24 },
);

interface Pending {
  readonly index: number;
  readonly resolve: () => void;
}

const base = summonPipe as unknown as SummonedPipe;
const summonMock = vi.mocked(client.summon);
const flush = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
};

function resultFor(index: number): SummonedPipe {
  return { ...base, pipe: { ...base.pipe, id: `p${index}` }, name: `Pipe ${index}` };
}

function resetWorld(): void {
  const empty = createEmptyPipe();
  useEditorStore.getState().replaceDocument({ pipe: empty, layout: autoLayout(empty) });
  useRunStore.getState().reset();
  useMediumStore.setState({ machine: initialState, catalog: null, announcement: '' });
  summonMock.mockReset();
}

describe('property: summon latest-wins and cancel (US3)', () => {
  beforeEach(resetWorld);

  it('only a current, confirmed summon ever changes the canvas, and each is one undo step', async () => {
    await fc.assert(
      fc.asyncProperty(ops, async (sequence) => {
        resetWorld();
        const pending: Pending[] = [];
        const cancelled = new Set<number>();
        let started = 0;
        let current: number | null = null;
        let confirmingFor: number | null = null;
        let placements = 0;

        summonMock.mockImplementation(
          () =>
            new Promise((resolve) => {
              const index = started;
              pending.push({
                index,
                resolve: () => {
                  resolve({ ok: true, value: resultFor(index) });
                },
              });
            }),
        );

        for (const op of sequence) {
          const before = useEditorStore.getState().pipe;
          const phaseBefore = useMediumStore.getState().machine.phase;
          switch (op.kind) {
            case 'submit':
              if (phaseBefore !== 'summoning' && phaseBefore !== 'confirming') {
                started += 1;
                current = started;
              }
              submitSummon('request', null);
              break;
            case 'cancel':
              if (phaseBefore === 'summoning' && current !== null) cancelled.add(current);
              cancelSummon();
              if (phaseBefore === 'summoning') current = null;
              break;
            case 'resolve': {
              const target = pending[op.pick % Math.max(1, pending.length)];
              target?.resolve();
              await flush();
              if (
                target !== undefined &&
                target.index === current &&
                useMediumStore.getState().machine.phase === 'confirming'
              ) {
                confirmingFor = target.index;
              } else if (target !== undefined && target.index === current) {
                placements += useEditorStore.getState().pipe.id === `p${target.index}` ? 1 : 0;
                current = null;
              }
              break;
            }
            case 'confirm':
              if (phaseBefore === 'confirming' && confirmingFor !== null) {
                confirmPlacement();
                placements += 1;
                confirmingFor = null;
                current = null;
              } else {
                confirmPlacement();
              }
              break;
            case 'decline':
              declinePlacement();
              if (phaseBefore === 'confirming') {
                confirmingFor = null;
                current = null;
              }
              break;
            case 'reset':
              resetSummon();
              break;
            case 'edit': {
              const state = useEditorStore.getState();
              state.commit(
                { pipe: { ...state.pipe, name: `edited ${state.revision}` }, layout: state.layout },
                { pipeChanged: true },
              );
              break;
            }
          }
          await flush();

          const pipeId = useEditorStore.getState().pipe.id;
          // A cancelled summon never reaches the canvas.
          for (const index of cancelled) expect(pipeId).not.toBe(`p${index}`);
          // While waiting for confirmation the summoned pipe stays off the canvas: only the
          // user's own edit can change what is shown.
          if (useMediumStore.getState().machine.phase === 'confirming' && op.kind !== 'edit') {
            expect(useEditorStore.getState().pipe).toBe(before);
          }
        }

        // Every placement is one undoable step on top of the edits.
        const past = useEditorStore.temporal.getState().pastStates.length;
        expect(past).toBeGreaterThanOrEqual(placements);
      }),
      { numRuns: 200 },
    );
  });

  it('a late answer for a cancelled summon changes nothing', async () => {
    let resolve: (value: Awaited<ReturnType<typeof client.summon>>) => void = () => undefined;
    summonMock.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const before = useEditorStore.getState().pipe;

    submitSummon('request', null);
    cancelSummon();
    resolve({ ok: true, value: resultFor(1) });
    await flush();

    expect(useEditorStore.getState().pipe).toBe(before);
    expect(useMediumStore.getState().machine.phase).toBe('idle');
  });
});
