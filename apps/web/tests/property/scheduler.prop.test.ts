import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fc } from './fc.config';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import graveyardOk from '../fixtures/run/graveyard-ok.json';
import { useEditorStore } from '../../src/editor/store';
import { useRunStore } from '../../src/run/store';
import * as client from '../../src/run/client';
import { resetRunnerForTests } from '../../src/run/runner';
import { startScheduler } from '../../src/run/scheduler';
import type { Pipe } from '../../src/pipe/schema';
import type { RunResult } from '../../src/run/guards';

const examplePipe = graveyard as unknown as Pipe;
const okResult = graveyardOk as unknown as RunResult;

describe('property: live preview scheduler rate & burst bounds', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('bounds total runs to <= ceil(span / 3000) + 1 for any sequence of edit timestamps', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 10, max: 2500 }), {
          minLength: 1,
          maxLength: 20,
        }),
        async (gaps) => {
          vi.setSystemTime(new Date('2026-11-17T00:00:00Z'));
          resetRunnerForTests();
          useRunStore.getState().reset();
          useEditorStore
            .getState()
            .replaceDocument(
              { pipe: structuredClone(examplePipe), layout: {} },
              { livePreview: true },
            );

          let runCount = 0;
          vi.spyOn(client, 'runPipe').mockImplementation(async () => {
            runCount += 1;
            return { ok: true, value: { outcome: 'ok', result: okResult } };
          });

          const stop = startScheduler();
          let span = 0;
          for (let i = 0; i < gaps.length; i += 1) {
            const gap = gaps[i]!;
            await vi.advanceTimersByTimeAsync(gap);
            span += gap;
            useEditorStore.getState().setPipeName(`Pipe ${i}`);
          }

          await vi.advanceTimersByTimeAsync(4000);
          stop();

          const maxAllowed = Math.ceil(span / 3000) + 1;
          expect(runCount).toBeLessThanOrEqual(maxAllowed);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('executes exactly 1 run for any burst of edits with gaps < 800 ms', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 1, max: 790 }), {
          minLength: 1,
          maxLength: 12,
        }),
        async (gaps) => {
          vi.setSystemTime(new Date('2026-11-17T00:00:00Z'));
          resetRunnerForTests();
          useRunStore.getState().reset();
          useEditorStore
            .getState()
            .replaceDocument(
              { pipe: structuredClone(examplePipe), layout: {} },
              { livePreview: true },
            );

          let runCount = 0;
          vi.spyOn(client, 'runPipe').mockImplementation(async () => {
            runCount += 1;
            return { ok: true, value: { outcome: 'ok', result: okResult } };
          });

          const stop = startScheduler();
          for (let i = 0; i < gaps.length; i += 1) {
            await vi.advanceTimersByTimeAsync(gaps[i]!);
            useEditorStore.getState().setPipeName(`Burst ${i}`);
          }

          await vi.advanceTimersByTimeAsync(4000);
          stop();

          expect(runCount).toBe(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
