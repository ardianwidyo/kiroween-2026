import { describe, expect, it } from 'vitest';
import { CATALOG, NODE_TYPES } from './catalog';
import { fieldMeta, validateNode } from './schema';

describe('node type catalog', () => {
  it('contains exactly the 10 schema node types', () => {
    expect(Object.keys(CATALOG).sort()).toEqual(
      [
        'source.feed',
        'source.json',
        'source.csv',
        'filter',
        'sort',
        'dedupe',
        'limit',
        'map',
        'merge',
        'output',
      ].sort(),
    );
    expect(NODE_TYPES).toHaveLength(10);
  });

  it('defines expected arity rules for sources, merge, and other nodes', () => {
    for (const entry of Object.values(CATALOG)) {
      if (entry.type.startsWith('source.')) {
        expect(entry.inputs).toEqual({ min: 0, max: 0 });
      } else if (entry.type === 'merge') {
        expect(entry.inputs).toEqual({ min: 2, max: null });
      } else {
        expect(entry.inputs).toEqual({ min: 1, max: 1 });
      }
    }
  });

  it('ensures every defaultConfig passes Ajv for its type except sources with empty url', () => {
    for (const entry of Object.values(CATALOG)) {
      const node = {
        id: 'testNode',
        type: entry.type,
        config: entry.defaultConfig,
      };
      const errors = validateNode(node);
      if (entry.type.startsWith('source.')) {
        expect(errors.length).toBeGreaterThan(0);
        expect(errors.every((e) => e.instancePath === '/config/url')).toBe(true);
      } else {
        expect(errors, `defaultConfig for ${entry.type}`).toEqual([]);
      }
    }
  });

  it('resolves every FieldSpec.schemaPointer in the schema', () => {
    for (const entry of Object.values(CATALOG)) {
      for (const field of entry.fields) {
        const meta = fieldMeta(field.schemaPointer);
        expect(meta, `${entry.type}.${field.key} (${field.schemaPointer})`).toBeDefined();
        expect(meta?.description.length).toBeGreaterThan(0);
      }
    }
  });

  it('matches the defaults specified in data-model.md', () => {
    expect(CATALOG['source.feed'].defaultConfig).toEqual({ url: '' });
    expect(CATALOG['source.csv'].defaultConfig).toEqual({ url: '' });
    expect(CATALOG['source.json'].defaultConfig).toEqual({ url: '' });
    expect(CATALOG.filter.defaultConfig).toEqual({
      field: 'title',
      op: 'contains',
      value: '',
    });
    expect(CATALOG.sort.defaultConfig).toEqual({
      field: 'published',
      direction: 'desc',
    });
    expect(CATALOG.dedupe.defaultConfig).toEqual({ field: 'link' });
    expect(CATALOG.limit.defaultConfig).toEqual({ count: 10 });
    expect(CATALOG.map.defaultConfig).toEqual({
      ops: [{ rename: { from: 'summary', to: 'description' } }],
    });
    expect(CATALOG.merge.defaultConfig).toEqual({});
    expect(CATALOG.output.defaultConfig).toEqual({});
  });
});
