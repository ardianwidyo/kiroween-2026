import { describe, expect, it } from 'vitest';
import graveyardOk from '../../tests/fixtures/run/graveyard-ok.json';
import graveyardHn404 from '../../tests/fixtures/run/graveyard-hn-404.json';
import { isErrorBody, isPipeSummaryList, isRunResult } from './guards';

describe('run response guards', () => {
  it('accepts recorded real responses graveyard-ok.json and graveyard-hn-404.json', () => {
    expect(isRunResult(graveyardOk)).toBe(true);
    expect(isRunResult(graveyardHn404)).toBe(true);
  });

  it('rejects invalid RunResult shapes', () => {
    expect(isRunResult(null)).toBe(false);
    expect(
      isRunResult({
        ...graveyardOk,
        nodes: {
          ...graveyardOk.nodes,
          hn: { ...graveyardOk.nodes.hn, status: 'weird' },
        },
      }),
    ).toBe(false);

    expect(
      isRunResult({
        ...graveyardOk,
        nodes: {
          ...graveyardOk.nodes,
          hn: { ...graveyardOk.nodes.hn, count: -1 },
        },
      }),
    ).toBe(false);

    expect(
      isRunResult({
        ...graveyardOk,
        nodes: {
          ...graveyardOk.nodes,
          hn: {
            ...graveyardOk.nodes.hn,
            preview: [{}, {}, {}, {}, {}, {}],
          },
        },
      }),
    ).toBe(false);

    expect(
      isRunResult({
        ...graveyardOk,
        nodes: {
          ...graveyardOk.nodes,
          hn: { ...graveyardOk.nodes.hn, upstreamErrors: 'not-array' },
        },
      }),
    ).toBe(false);

    expect(
      isRunResult({
        ...graveyardOk,
        nodes: {
          ...graveyardOk.nodes,
          hn: { ...graveyardOk.nodes.hn, error: { code: 'http_status' } },
        },
      }),
    ).toBe(false);
  });

  it('validates ErrorBody with optional issues', () => {
    expect(isErrorBody({ error: { code: 'not_found', message: 'Not found' } })).toBe(true);
    expect(
      isErrorBody({
        error: { code: 'invalid_pipe', message: 'Invalid' },
        issues: [{ code: 'cycle', message: 'Loop', nodeId: 'a' }],
      }),
    ).toBe(true);
    expect(isErrorBody({ error: { code: 123, message: 'Bad' } })).toBe(false);
    expect(
      isErrorBody({
        error: { code: 'invalid_pipe', message: 'Invalid' },
        issues: [{ code: 'cycle' }],
      }),
    ).toBe(false);
  });

  it('validates PipeSummaryList', () => {
    expect(
      isPipeSummaryList({
        pipes: [
          {
            id: 'graveyard-shift-ai-news',
            name: 'Graveyard Shift AI News',
            description: 'Desc',
            example: true,
            nodeCount: 8,
          },
        ],
      }),
    ).toBe(true);
    expect(isPipeSummaryList({ pipes: 'nope' })).toBe(false);
    expect(isPipeSummaryList({ pipes: [{ id: 'a' }] })).toBe(false);
  });
});
