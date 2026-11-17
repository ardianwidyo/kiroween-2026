import {
  isErrorBody,
  isPipeSummaryList,
  isRunResult,
  type PipeSummary,
  type RunResult,
  type ValidationIssue,
} from './guards';
import type { Pipe } from '../pipe/schema';

export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export type ServiceErrorKind =
  'network' | 'rate_limited' | 'too_large' | 'not_found' | 'server' | 'bad_response';

export interface ServiceError {
  readonly kind: ServiceErrorKind;
  readonly message: string;
  readonly retryAt?: number;
}

export type RunOutcome =
  | { readonly outcome: 'ok'; readonly result: RunResult }
  | { readonly outcome: 'rejected'; readonly issues: readonly ValidationIssue[] };

const CLIENT_TIMEOUT_MS = 35_000;
const COOLDOWN_MS = 60_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  callerSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, CLIENT_TIMEOUT_MS);

  const onCallerAbort = (): void => {
    controller.abort();
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timeoutId);
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

function mapStatusError(status: number): ServiceError {
  if (status === 404) {
    return { kind: 'not_found', message: 'That example has vanished' };
  }
  if (status === 413) {
    return {
      kind: 'too_large',
      message: 'This pipe is too heavy to summon — remove some nodes',
    };
  }
  if (status === 429) {
    return {
      kind: 'rate_limited',
      message: 'Too many summonings',
      retryAt: Date.now() + COOLDOWN_MS,
    };
  }
  if (status === 422) {
    return {
      kind: 'server',
      message: 'The pipe could not be read',
    };
  }
  return {
    kind: 'server',
    message: 'The spirits are restless — try again in a moment',
  };
}

export async function listPipes(): Promise<Result<readonly PipeSummary[], ServiceError>> {
  let res: Response;
  try {
    res = await fetchWithTimeout('/api/pipes', { method: 'GET' });
  } catch {
    return {
      ok: false,
      error: {
        kind: 'network',
        message: "Can't reach the other side — check your connection",
      },
    };
  }

  if (!res.ok) {
    return { ok: false, error: mapStatusError(res.status) };
  }

  try {
    const data: unknown = await res.json();
    if (!isPipeSummaryList(data)) {
      return {
        ok: false,
        error: {
          kind: 'bad_response',
          message: 'The spirits are restless — try again in a moment',
        },
      };
    }
    return { ok: true, value: data.pipes };
  } catch {
    return {
      ok: false,
      error: {
        kind: 'bad_response',
        message: 'The spirits are restless — try again in a moment',
      },
    };
  }
}

export async function getPipe(id: string): Promise<Result<unknown, ServiceError>> {
  let res: Response;
  try {
    res = await fetchWithTimeout(`/api/pipes/${encodeURIComponent(id)}`, {
      method: 'GET',
    });
  } catch {
    return {
      ok: false,
      error: {
        kind: 'network',
        message: "Can't reach the other side — check your connection",
      },
    };
  }

  if (!res.ok) {
    return { ok: false, error: mapStatusError(res.status) };
  }

  try {
    const data: unknown = await res.json();
    return { ok: true, value: data };
  } catch {
    return {
      ok: false,
      error: {
        kind: 'bad_response',
        message: 'The spirits are restless — try again in a moment',
      },
    };
  }
}

export async function runPipe(
  pipe: Pipe,
  signal?: AbortSignal,
): Promise<Result<RunOutcome, ServiceError>> {
  let res: Response;
  try {
    res = await fetchWithTimeout(
      '/api/pipes/run',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipe }),
      },
      signal,
    );
  } catch {
    return {
      ok: false,
      error: {
        kind: 'network',
        message: "Can't reach the other side — check your connection",
      },
    };
  }

  if (res.status === 422) {
    try {
      const data: unknown = await res.json();
      if (isErrorBody(data) && data.error.code === 'invalid_pipe' && data.issues) {
        return {
          ok: true,
          value: { outcome: 'rejected', issues: data.issues },
        };
      }
    } catch {
      // fall through to 422 server error
    }
    return {
      ok: false,
      error: { kind: 'server', message: 'The pipe could not be read' },
    };
  }

  if (!res.ok) {
    return { ok: false, error: mapStatusError(res.status) };
  }

  try {
    const data: unknown = await res.json();
    if (!isRunResult(data)) {
      return {
        ok: false,
        error: {
          kind: 'bad_response',
          message: 'The spirits are restless — try again in a moment',
        },
      };
    }
    return { ok: true, value: { outcome: 'ok', result: data } };
  } catch {
    return {
      ok: false,
      error: {
        kind: 'bad_response',
        message: 'The spirits are restless — try again in a moment',
      },
    };
  }
}
