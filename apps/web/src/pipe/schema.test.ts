import { describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import restless from '../../../../packages/pipe-schema/examples/restless-earth-ledger.json';
import tremors from '../../../../packages/pipe-schema/examples/tremors-from-below.json';
import { fieldMeta, validatePipe } from './schema';

describe('pipe schema & metadata', () => {
  it('accepts all 3 example files from packages/pipe-schema/examples/', () => {
    expect(validatePipe(graveyard)).toEqual([]);
    expect(validatePipe(restless)).toEqual([]);
    expect(validatePipe(tremors)).toEqual([]);
  });

  it('rejects a node with unknown type "scrape"', () => {
    const doc = {
      ...graveyard,
      nodes: [
        { id: 'bad', type: 'scrape', config: {} },
        { id: 'out', type: 'output', config: {} },
      ],
    };
    const errors = validatePipe(doc);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.instancePath.startsWith('/nodes/0'))).toBe(true);
  });

  it('rejects limit.count = -1 with instancePath /nodes/<i>/config/count', () => {
    const doc = {
      schemaVersion: 1,
      id: 'bad-limit',
      name: 'Bad Limit',
      nodes: [
        { id: 'hn', type: 'source.feed', config: { url: 'https://hnrss.org/frontpage' } },
        { id: 'lim', type: 'limit', config: { count: -1 } },
        { id: 'out', type: 'output', config: {} },
      ],
      edges: [
        { from: 'hn', to: 'lim' },
        { from: 'lim', to: 'out' },
      ],
    };
    const errors = validatePipe(doc);
    expect(errors.some((e) => e.instancePath === '/nodes/1/config/count')).toBe(true);
  });

  it('looks up fieldMeta for #/$defs/LimitConfig/properties/count', () => {
    const meta = fieldMeta('#/$defs/LimitConfig/properties/count');
    expect(meta).toBeDefined();
    expect(meta?.description).toBe('Number of items to keep from the start of the list.');
    expect(meta?.minimum).toBe(0);
    expect(meta?.maximum).toBe(500);
  });
});
