import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fc } from './fc.config';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import graveyardOk from '../fixtures/run/graveyard-ok.json';
import { useEditorStore } from '../../src/editor/store';
import { useRunStore } from '../../src/run/store';
import * as client from '../../src/run/client';
import { resetRunnerForTests, runOnce } from '../../src/run/runner';
import type { Pipe } from '../../src/pipe/schema';
import type { RunResult } from '../../src/run/guards';

const examplePipe = graveyard as unknown as Pipe;
const okResult = graveyardOk as unknown as RunResult;

describe('property: runner latest-wins (SC-005)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('never applies a stale response across arbitrary interleavings of commits and arrivals', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            commitGapMs: fc.integer({ min: 5, max: 60 }),
            responseDelayMs: fc.integer({ min: 5, max: 120 }),
            triggerRun: fc.boolean(),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        async (steps) => {
          resetRunnerForTests();
          useRunStore.getState().reset();
          useEditorStore.getState().replaceDocument({ pipe: examplePipe, layout: {} });

          vi.spyOn(client, 'runPipe').mockImplementation((pipe) => {
            const delay = Number(pipe.description) || 10;
            return new Promise((resolve) => {
              setTimeout(() => {
                resolve({
                  ok: true,
                  value: {
                    outcome: 'ok',
                    result: {
                      ...okResult,
                      durationMs: delay,
                    },
                  },
                });
              }, delay);
            });
          });

          const promises: Promise<void>[] = [];
          for (const step of steps) {
            await vi.advanceTimersByTimeAsync(step.commitGapMs);
            const curr = useEditorStore.getState();
            curr.commit(
              {
                pipe: { ...curr.pipe, description: String(step.responseDelayMs) },
                layout: curr.layout,
              },
              { pipeChanged: true },
            );
            if (step.triggerRun) {
              promises.push(runOnce());
            }
          }

          await vi.advanceTimersByTimeAsync(500);
          await Promise.all(promises);

          const finalEditorRev = useEditorStore.getState().previewRevision;
          const finalRunState = useRunStore.getState();

          if (finalRunState.resultRevision !== null) {
            expect(finalRunState.resultRevision).toBeLessThanOrEqual(finalEditorRev);
            // If the last step triggered a run, it must equal the final previewRevision
            if (steps[steps.length - 1]?.triggerRun) {
              expect(finalRunState.resultRevision).toBe(finalEditorRev);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
