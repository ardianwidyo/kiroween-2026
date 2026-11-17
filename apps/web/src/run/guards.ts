export interface PipeItem {
  readonly title?: string;
  readonly link?: string;
  readonly published?: string;
  readonly summary?: string;
  readonly extra?: Readonly<Record<string, unknown>>;
}

export interface NodeError {
  readonly code: string;
  readonly message: string;
  readonly hint?: string;
}

export type EngineNodeStatus = 'success' | 'error' | 'skipped';

export interface NodeReport {
  readonly status: EngineNodeStatus;
  readonly count: number;
  readonly preview: readonly PipeItem[];
  readonly error?: NodeError;
  readonly warnings?: readonly string[];
  readonly truncated: boolean;
  readonly upstreamErrors: readonly string[];
  readonly durationMs?: number;
}

export interface RunResult {
  readonly output: readonly PipeItem[];
  readonly nodes: Readonly<Record<string, NodeReport>>;
  readonly durationMs?: number;
  readonly startedAt?: string;
}

export interface ValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly nodeId?: string;
  readonly edge?: { readonly from: string; readonly to: string };
  readonly path?: string;
}

export interface ErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
  readonly issues?: readonly ValidationIssue[];
}

export interface PipeSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly example: boolean;
  readonly nodeCount: number;
}

export interface PipeSummaryList {
  readonly pipes: readonly PipeSummary[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isNodeError(v: unknown): v is NodeError {
  if (!isObject(v)) return false;
  if (typeof v['code'] !== 'string' || typeof v['message'] !== 'string') return false;
  if (v['hint'] !== undefined && typeof v['hint'] !== 'string') return false;
  return true;
}

export function isNodeReport(v: unknown): v is NodeReport {
  if (!isObject(v)) return false;
  const status = v['status'];
  if (status !== 'success' && status !== 'error' && status !== 'skipped') return false;
  const count = v['count'];
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return false;
  const preview = v['preview'];
  if (!Array.isArray(preview) || preview.length > 5) return false;
  if (!preview.every((item) => isObject(item))) return false;
  if (typeof v['truncated'] !== 'boolean') return false;
  const upstreamErrors = v['upstreamErrors'];
  if (!Array.isArray(upstreamErrors) || !upstreamErrors.every((id) => typeof id === 'string')) {
    return false;
  }
  if (v['error'] !== undefined && v['error'] !== null && !isNodeError(v['error'])) {
    return false;
  }
  return true;
}

export function isRunResult(v: unknown): v is RunResult {
  if (!isObject(v)) return false;
  if (!Array.isArray(v['output']) || !v['output'].every((item) => isObject(item))) {
    return false;
  }
  const nodes = v['nodes'];
  if (!isObject(nodes)) return false;
  for (const report of Object.values(nodes)) {
    if (!isNodeReport(report)) return false;
  }
  return true;
}

export function isValidationIssue(v: unknown): v is ValidationIssue {
  if (!isObject(v)) return false;
  if (typeof v['code'] !== 'string' || typeof v['message'] !== 'string') return false;
  if (v['nodeId'] !== undefined && v['nodeId'] !== null && typeof v['nodeId'] !== 'string') {
    return false;
  }
  if (v['edge'] !== undefined && v['edge'] !== null) {
    if (
      !isObject(v['edge']) ||
      typeof v['edge']['from'] !== 'string' ||
      typeof v['edge']['to'] !== 'string'
    ) {
      return false;
    }
  }
  if (v['path'] !== undefined && v['path'] !== null && typeof v['path'] !== 'string') {
    return false;
  }
  return true;
}

export function isErrorBody(v: unknown): v is ErrorBody {
  if (!isObject(v)) return false;
  const err = v['error'];
  if (!isObject(err)) return false;
  if (typeof err['code'] !== 'string' || typeof err['message'] !== 'string') return false;
  if (v['issues'] !== undefined) {
    if (!Array.isArray(v['issues']) || !v['issues'].every(isValidationIssue)) {
      return false;
    }
  }
  return true;
}

export function isPipeSummaryList(v: unknown): v is PipeSummaryList {
  if (!isObject(v)) return false;
  const pipes = v['pipes'];
  if (!Array.isArray(pipes)) return false;
  for (const p of pipes) {
    if (!isObject(p)) return false;
    if (
      typeof p['id'] !== 'string' ||
      typeof p['name'] !== 'string' ||
      typeof p['description'] !== 'string' ||
      typeof p['example'] !== 'boolean' ||
      typeof p['nodeCount'] !== 'number'
    ) {
      return false;
    }
  }
  return true;
}
