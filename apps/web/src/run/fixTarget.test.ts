import { describe, expect, it } from 'vitest';
import { fixTarget } from './fixTarget';

describe('fixTarget (research R13)', () => {
  it('maps source runtime codes to url', () => {
    for (const code of [
      'fetch_failed',
      'http_status',
      'timeout',
      'too_large',
      'blocked_url',
      'parse_error',
    ]) {
      expect(fixTarget('source.feed', code)).toBe('url');
      expect(fixTarget('source.json', code)).toBe('url');
      expect(fixTarget('source.csv', code)).toBe('url');
    }
  });

  it('maps invalid_regex to value and invalid_date to from or to', () => {
    expect(fixTarget('filter', 'invalid_regex')).toBe('value');
    expect(fixTarget('filter', 'invalid_date')).toBe('from');
    expect(fixTarget('filter', 'invalid_date', '/nodes/1/config/from')).toBe('from');
    expect(fixTarget('filter', 'invalid_date', '/nodes/1/config/to')).toBe('to');
  });

  it('maps schema issues with config pointer to the field key', () => {
    expect(fixTarget('limit', 'schema', '/nodes/3/config/count')).toBe('count');
    expect(fixTarget('sort', 'schema', '/nodes/2/config/direction')).toBe('direction');
  });

  it('maps arity, output_count, and unknown_node to connections', () => {
    expect(fixTarget('merge', 'arity')).toBe('connections');
    expect(fixTarget('output', 'output_count')).toBe('connections');
    expect(fixTarget('filter', 'unknown_node')).toBe('connections');
  });

  it('falls back to the first field of the node type for unknown codes', () => {
    expect(fixTarget('dedupe', 'mystery_error')).toBe('field');
    expect(fixTarget('limit', 'mystery_error')).toBe('count');
    expect(fixTarget('merge', 'mystery_error')).toBe('connections');
  });
});
