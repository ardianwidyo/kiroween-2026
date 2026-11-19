import type { Pipe } from '../pipe/schema';

export type SummonOrigin = 'request' | 'catalog';
export type MediumReason = 'not_configured' | 'resting' | 'unreachable';

export interface SummonSource {
  readonly nodeId: string;
  readonly origin: SummonOrigin;
}

export interface SummonedPipe {
  readonly outcome: 'pipe';
  readonly pipe: Pipe;
  readonly name: string;
  readonly description: string;
  readonly sources: readonly SummonSource[];
  readonly leftOut: readonly string[];
  readonly attempts: 1 | 2;
  readonly savedAnswer: boolean;
}

export interface SummonDeclined {
  readonly outcome: 'declined';
  readonly reason: string;
  readonly attempts: 1 | 2;
}

export interface SummonFailed {
  readonly outcome: 'failed';
  readonly kind: 'checks_failed';
  readonly message: string;
  readonly attempts: 1 | 2;
}

export type SummonResponse = SummonedPipe | SummonDeclined | SummonFailed;

export interface MediumExample {
  readonly id: string;
  readonly request: string;
}

export interface MediumStatus {
  readonly available: boolean;
  readonly reason: MediumReason | null;
  readonly provider: string;
  readonly maxRequestLength: number;
  readonly examples: readonly MediumExample[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isText(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isAttempts(v: unknown): v is 1 | 2 {
  return v === 1 || v === 2;
}

function isSource(v: unknown): v is SummonSource {
  return (
    isObject(v) &&
    typeof v['nodeId'] === 'string' &&
    (v['origin'] === 'request' || v['origin'] === 'catalog')
  );
}

function isSummonedPipe(v: Record<string, unknown>): boolean {
  return (
    isObject(v['pipe']) &&
    isText(v['name']) &&
    isText(v['description']) &&
    Array.isArray(v['sources']) &&
    v['sources'].every(isSource) &&
    Array.isArray(v['leftOut']) &&
    v['leftOut'].every((note) => typeof note === 'string') &&
    isAttempts(v['attempts']) &&
    typeof v['savedAnswer'] === 'boolean'
  );
}

export function isSummonResponse(v: unknown): v is SummonResponse {
  if (!isObject(v)) return false;
  switch (v['outcome']) {
    case 'pipe':
      return isSummonedPipe(v);
    case 'declined':
      return isText(v['reason']) && isAttempts(v['attempts']);
    case 'failed':
      return v['kind'] === 'checks_failed' && isText(v['message']) && isAttempts(v['attempts']);
    default:
      return false;
  }
}

function isReason(v: unknown): v is MediumReason | null {
  return v === null || v === 'not_configured' || v === 'resting' || v === 'unreachable';
}

function isExample(v: unknown): v is MediumExample {
  return isObject(v) && typeof v['id'] === 'string' && isText(v['request']);
}

export function isMediumStatus(v: unknown): v is MediumStatus {
  return (
    isObject(v) &&
    typeof v['available'] === 'boolean' &&
    isReason(v['reason']) &&
    typeof v['provider'] === 'string' &&
    typeof v['maxRequestLength'] === 'number' &&
    Array.isArray(v['examples']) &&
    v['examples'].every(isExample)
  );
}

export interface MediumErrorBody {
  readonly code: string;
  readonly reason?: MediumReason;
  readonly retryAfterSeconds?: number;
}

/** The parts of an error response the client acts on; anything else is ignored. */
export function readErrorBody(v: unknown): MediumErrorBody | null {
  if (!isObject(v) || !isObject(v['error']) || typeof v['error']['code'] !== 'string') {
    return null;
  }
  const reason = v['reason'];
  const retry = v['retryAfterSeconds'];
  return {
    code: v['error']['code'],
    ...(reason === 'not_configured' || reason === 'resting' || reason === 'unreachable'
      ? { reason }
      : {}),
    ...(typeof retry === 'number' && Number.isFinite(retry) && retry > 0
      ? { retryAfterSeconds: retry }
      : {}),
  };
}
