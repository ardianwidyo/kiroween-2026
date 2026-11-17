import { describe, expect, it } from 'vitest';
import { isEdgeFlowing, nodeDisplayStatus } from './display';
import type { NodeReport } from './guards';

const baseReport: NodeReport = {
  status: 'success',
  count: 10,
  preview: [],
  warnings: [],
  truncated: false,
  upstreamErrors: [],
  durationMs: 10,
};

describe('node display status & edge flowing', () => {
  it('maps every row of the Node display status table', () => {
    expect(nodeDisplayStatus(baseReport, { stale: false, hasLocalProblem: false })).toEqual({
      status: 'alive',
      badge: '✓ 10',
      effect: 'ectoplasm',
    });

    expect(
      nodeDisplayStatus(
        { ...baseReport, count: 0, upstreamErrors: ['hn'] },
        {
          stale: false,
          hasLocalProblem: false,
          upstreamLabels: { hn: 'Hacker News' },
        },
      ),
    ).toEqual({
      status: 'starved',
      badge: 'No input — Hacker News is cursed',
      effect: 'none',
    });

    expect(
      nodeDisplayStatus(
        { ...baseReport, count: 5, upstreamErrors: ['hn'] },
        { stale: false, hasLocalProblem: false },
      ),
    ).toEqual({
      status: 'partial',
      badge: '✓ 5 · 1 cursed upstream',
      effect: 'ectoplasm',
    });

    expect(
      nodeDisplayStatus(
        {
          ...baseReport,
          status: 'error',
          count: 0,
          error: { code: 'http_status', message: '404' },
        },
        { stale: false, hasLocalProblem: false },
      ),
    ).toEqual({
      status: 'cursed',
      badge: 'Cursed',
      effect: 'tombstone',
    });

    expect(
      nodeDisplayStatus(
        { ...baseReport, status: 'skipped', count: 0 },
        { stale: false, hasLocalProblem: false },
      ),
    ).toEqual({
      status: 'adrift',
      badge: 'Not part of the run',
      effect: 'dimmed',
    });

    expect(nodeDisplayStatus(undefined, { stale: false, hasLocalProblem: false })).toEqual({
      status: 'unknown',
      badge: 'Not run yet',
      effect: 'none',
    });

    expect(nodeDisplayStatus(baseReport, { stale: false, hasLocalProblem: true })).toEqual({
      status: 'invalid',
      badge: 'Needs attention',
      effect: 'blood',
    });
  });

  it('marks an edge flowing only when from node is alive or partial with count > 0 and not stale', () => {
    expect(isEdgeFlowing(baseReport, false)).toBe(true);
    expect(isEdgeFlowing({ ...baseReport, count: 3, upstreamErrors: ['hn'] }, false)).toBe(true);
    expect(isEdgeFlowing({ ...baseReport, count: 0 }, false)).toBe(false);
    expect(isEdgeFlowing(baseReport, true)).toBe(false);
    expect(isEdgeFlowing({ ...baseReport, status: 'error', count: 0 }, false)).toBe(false);
    expect(isEdgeFlowing(undefined, false)).toBe(false);
  });
});
