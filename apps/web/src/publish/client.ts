import type { Pipe } from '../pipe/schema';
import type { Result } from '../run/client';
import type { ValidationIssue } from '../run/guards';
import { isPublishResponse, readErrorBody, type PublishResponse } from './guards';

export type PublishErrorKind =
  | 'network'
  | 'timeout'
  | 'refused'
  | 'too_large'
  | 'rate_limited'
  | 'store_unavailable'
  | 'server'
  | 'bad_response'
  | 'aborted';

export interface PublishServiceError {
  readonly kind: PublishErrorKind;
  readonly message: string;
  readonly retryAt?: number;
  readonly issues?: readonly ValidationIssue[];
}

const CLIENT_TIMEOUT_MS = 20_000;
const DEFAULT_WAIT_SECONDS = 60;

export const PUBLISH_MESSAGES = {
  network: 'The service cannot be reached.',
  timeout: 'The service took too long. Try again.',
  too_large: 'This pipe is too heavy to publish. Remove some nodes.',
  store_unavailable: 'The crypt is unreachable. Try again in a few minutes.',
  server: 'The spirits are restless — try again in a moment',
  bad_response: 'The spirits are restless — try again in a moment',
  aborted: 'Publishing cancelled.',
} as const;

function fail(error: PublishServiceError): Result<never, PublishServiceError> {
  return { ok: false, error };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

async function errorFor(response: Response): Promise<PublishServiceError> {
  const body = readErrorBody(await readJson(response));
  switch (response.status) {
    case 413:
      return { kind: 'too_large', message: PUBLISH_MESSAGES.too_large };
    case 422: {
      const issues = body?.issues ?? [];
      const first = issues[0]?.message ?? 'It could not be read.';
      return {
        kind: 'refused',
        message: `The service refused this pipe: ${first}`,
        issues,
      };
    }
    case 429: {
      const seconds = body?.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS;
      return {
        kind: 'rate_limited',
        message: `Too many publications. Try again in ${String(seconds)} seconds.`,
        retryAt: Date.now() + seconds * 1000,
      };
    }
    case 503:
      return { kind: 'store_unavailable', message: PUBLISH_MESSAGES.store_unavailable };
    default:
      return { kind: 'server', message: PUBLISH_MESSAGES.server };
  }
}

export async function publish(
  pipe: Pipe,
  signal?: AbortSignal,
): Promise<Result<PublishResponse, PublishServiceError>> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_TIMEOUT_MS);
  const onCallerAbort = (): void => {
    controller.abort();
  };
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', onCallerAbort, { once: true });

  try {
    const response = await fetch('/api/published', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pipe }),
      signal: controller.signal,
    });
    if (!response.ok) return fail(await errorFor(response));
    const data = await readJson(response);
    if (!isPublishResponse(data)) {
      return fail({ kind: 'bad_response', message: PUBLISH_MESSAGES.bad_response });
    }
    return { ok: true, value: data };
  } catch {
    if (timedOut) return fail({ kind: 'timeout', message: PUBLISH_MESSAGES.timeout });
    if (signal?.aborted) return fail({ kind: 'aborted', message: PUBLISH_MESSAGES.aborted });
    return fail({ kind: 'network', message: PUBLISH_MESSAGES.network });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}
