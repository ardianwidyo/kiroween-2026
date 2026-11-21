import type { Pipe } from '../pipe/schema';
import type { Result } from '../run/client';
import type { ValidationIssue } from '../run/guards';
import {
  isPublishedPipe,
  isPublishResponse,
  isSharedRun,
  readErrorBody,
  type PublishedPipe,
  type PublishResponse,
  type SharedRun,
} from './guards';

export type PublishErrorKind =
  | 'network'
  | 'timeout'
  | 'refused'
  | 'too_large'
  | 'rate_limited'
  | 'gone'
  | 'invalid_key'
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
  gone: 'This pipe has been laid to rest.',
  invalid_key: 'That key does not open this pipe.',
  store_unavailable: 'The crypt is unreachable. Try again in a few minutes.',
  server: 'The spirits are restless — try again in a moment',
  bad_response: 'The spirits are restless — try again in a moment',
  aborted: 'Cancelled.',
} as const;

/** What the request is for: it decides the wording of the rate-limit message. */
type Subject = 'publications' | 'runs' | 'requests' | 'changes';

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

async function errorFor(response: Response, subject: Subject): Promise<PublishServiceError> {
  const body = readErrorBody(await readJson(response));
  switch (response.status) {
    case 401:
      return { kind: 'invalid_key', message: PUBLISH_MESSAGES.invalid_key };
    case 404:
      return { kind: 'gone', message: PUBLISH_MESSAGES.gone };
    case 413:
      return { kind: 'too_large', message: PUBLISH_MESSAGES.too_large };
    case 422: {
      const issues = body?.issues ?? [];
      const first = issues[0]?.message ?? 'It could not be read.';
      return { kind: 'refused', message: `The service refused this pipe: ${first}`, issues };
    }
    case 429: {
      const seconds = body?.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS;
      return {
        kind: 'rate_limited',
        message: `Too many ${subject}. Try again in ${String(seconds)} seconds.`,
        retryAt: Date.now() + seconds * 1000,
      };
    }
    case 503:
      return { kind: 'store_unavailable', message: PUBLISH_MESSAGES.store_unavailable };
    default:
      return { kind: 'server', message: PUBLISH_MESSAGES.server };
  }
}

async function request<T>(
  url: string,
  init: RequestInit,
  accepts: (value: unknown) => value is T,
  subject: Subject,
  signal?: AbortSignal,
): Promise<Result<T, PublishServiceError>> {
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
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) return fail(await errorFor(response, subject));
    const data = await readJson(response);
    if (!accepts(data)) {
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

export function publish(
  pipe: Pipe,
  signal?: AbortSignal,
): Promise<Result<PublishResponse, PublishServiceError>> {
  return request(
    '/api/published',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pipe }),
    },
    isPublishResponse,
    'publications',
    signal,
  );
}

/** The definition of a published pipe, for the share page and "Open a copy". */
export function getPublished(
  id: string,
  signal?: AbortSignal,
): Promise<Result<PublishedPipe, PublishServiceError>> {
  return request(
    `/api/published/${encodeURIComponent(id)}`,
    { method: 'GET' },
    isPublishedPipe,
    'requests',
    signal,
  );
}

/** Run a published pipe through the shared snapshot. */
export function runPublished(
  id: string,
  signal?: AbortSignal,
): Promise<Result<SharedRun, PublishServiceError>> {
  return request(
    `/api/published/${encodeURIComponent(id)}/run`,
    { method: 'POST' },
    isSharedRun,
    'runs',
    signal,
  );
}

const MANAGE_HEADER = 'X-Manage-Key';

/** Replace a published pipe in place. The key travels only in the `X-Manage-Key` header. */
export function updatePublished(
  id: string,
  pipe: Pipe,
  manageKey: string,
  signal?: AbortSignal,
): Promise<Result<PublishedPipe, PublishServiceError>> {
  return request(
    `/api/published/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', [MANAGE_HEADER]: manageKey },
      body: JSON.stringify({ pipe }),
    },
    isPublishedPipe,
    'changes',
    signal,
  );
}

const isEmptyBody = (value: unknown): value is undefined => value === undefined;

/** Take a published pipe down. A 204 has no body, so success carries nothing. */
export function unpublish(
  id: string,
  manageKey: string,
  signal?: AbortSignal,
): Promise<Result<undefined, PublishServiceError>> {
  return request(
    `/api/published/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: { [MANAGE_HEADER]: manageKey } },
    isEmptyBody,
    'changes',
    signal,
  );
}
