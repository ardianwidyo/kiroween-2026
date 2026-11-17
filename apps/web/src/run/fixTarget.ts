import { CATALOG } from '../pipe/catalog';
import type { NodeType } from '../pipe/schema';

const SOURCE_RUNTIME_CODES = new Set([
  'fetch_failed',
  'http_status',
  'timeout',
  'too_large',
  'blocked_url',
  'parse_error',
]);

const CONNECTION_CODES = new Set(['arity', 'output_count', 'unknown_node']);

export function fixTarget(nodeType: NodeType, issueOrErrorCode: string, path?: string): string {
  if (SOURCE_RUNTIME_CODES.has(issueOrErrorCode)) {
    return 'url';
  }
  if (issueOrErrorCode === 'invalid_regex') {
    return 'value';
  }
  if (issueOrErrorCode === 'invalid_date') {
    if (path && path.endsWith('/to')) {
      return 'to';
    }
    return 'from';
  }
  if (issueOrErrorCode === 'schema' && path) {
    const configMatch = /\/config\/([^/]+)/.exec(path);
    if (configMatch?.[1]) {
      return configMatch[1];
    }
  }
  if (CONNECTION_CODES.has(issueOrErrorCode)) {
    return 'connections';
  }
  const firstField = CATALOG[nodeType]?.fields[0]?.key;
  return firstField ?? 'connections';
}
