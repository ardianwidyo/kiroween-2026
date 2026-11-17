import { describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import restless from '../../../../packages/pipe-schema/examples/restless-earth-ledger.json';
import tremors from '../../../../packages/pipe-schema/examples/tremors-from-below.json';
import { autoLayout, NODE_HEIGHT, NODE_WIDTH, type Layout } from './layout';
import type { Pipe } from '../pipe/schema';

function boxesOverlap(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return (
    a.x < b.x + NODE_WIDTH &&
    a.x + NODE_WIDTH > b.x &&
    a.y < b.y + NODE_HEIGHT &&
    a.y + NODE_HEIGHT > b.y
  );
}

function assertNoOverlaps(layout: Layout): void {
  const entries = Object.entries(layout);
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const [idA, posA] = entries[i]!;
      const [idB, posB] = entries[j]!;
      expect(boxesOverlap(posA, posB), `${idA} overlaps ${idB}`).toBe(false);
    }
  }
}

describe('autoLayout', () => {
  it('places all 3 examples with no overlapping 220x96 boxes', () => {
    for (const ex of [graveyard, restless, tremors] as unknown as Pipe[]) {
      const layout = autoLayout(ex);
      expect(Object.keys(layout).sort()).toEqual(ex.nodes.map((n) => n.id).sort());
      assertNoOverlaps(layout);
    }
  });

  it('produces deterministic output and preserves existing positions while dropping unknown keys', () => {
    const pipe = graveyard as unknown as Pipe;
    const first = autoLayout(pipe);
    const second = autoLayout(pipe);
    expect(first).toEqual(second);

    const withOverride = autoLayout(pipe, {
      hn: { x: 777, y: 888 },
      ghost: { x: 1, y: 2 },
    });
    expect(withOverride['hn']).toEqual({ x: 777, y: 888 });
    expect(withOverride['ghost']).toBeUndefined();
    expect(withOverride['arxiv']).toEqual(first['arxiv']);
  });
});
