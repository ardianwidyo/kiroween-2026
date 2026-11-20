import { isValidationIssue, type ValidationIssue } from '../run/guards';

export interface PublishLinks {
  readonly page: string;
  readonly json: string;
  readonly rss: string;
}

export interface PublishResponse {
  readonly id: string;
  readonly manageKey: string;
  readonly links: PublishLinks;
  readonly publishedAt: string;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isText(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isLinks(v: unknown): v is PublishLinks {
  return isObject(v) && isText(v['page']) && isText(v['json']) && isText(v['rss']);
}

export function isPublishResponse(v: unknown): v is PublishResponse {
  return (
    isObject(v) &&
    isText(v['id']) &&
    isText(v['manageKey']) &&
    isLinks(v['links']) &&
    isText(v['publishedAt'])
  );
}

export interface PublishErrorBody {
  readonly code: string;
  readonly retryAfterSeconds?: number;
  readonly issues?: readonly ValidationIssue[];
}

/** The parts of an error response the client acts on; anything else is ignored. */
export function readErrorBody(v: unknown): PublishErrorBody | null {
  if (!isObject(v) || !isObject(v['error']) || typeof v['error']['code'] !== 'string') {
    return null;
  }
  const retry = v['retryAfterSeconds'];
  const issues = Array.isArray(v['issues']) ? v['issues'].filter(isValidationIssue) : [];
  return {
    code: v['error']['code'],
    ...(typeof retry === 'number' && Number.isFinite(retry) && retry > 0
      ? { retryAfterSeconds: retry }
      : {}),
    ...(issues.length > 0 ? { issues } : {}),
  };
}
