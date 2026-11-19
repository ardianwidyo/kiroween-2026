import type { Result } from '../run/client';
import {
  isMediumStatus,
  isSummonResponse,
  readErrorBody,
  type MediumReason,
  type MediumStatus,
  type SummonResponse,
} from './guards';

export type MediumErrorKind =
  | 'network'
  | 'rate_limited'
  | 'timeout'
  | 'unavailable'
  | 'provider'
  | 'invalid'
  | 'server'
  | 'bad_response'
  | 'aborted';

export interface MediumServiceError {
  readonly kind: MediumErrorKind;
  readonly message: string;
  readonly retryAt?: number;
  readonly reason?: MediumReason;
}

export interface SummonRequest {
  readonly request: string;
  readonly exampleId: string | null;
}

const CLIENT_TIMEOUT_MS = 35_000;
const DEFAULT_WAIT_SECONDS = 60;
const AWAY = 'The example séances still work.';

export const UNAVAILABLE_MESSAGES: Readonly<Record<MediumReason, string>> = {
  not_configured: `The medium is away tonight. ${AWAY}`,
  resting: `The medium is resting until tomorrow. ${AWAY}`,
  unreachable: `The medium lost its way to the other side. ${AWAY}`,
};

const MESSAGES = {
  network: 'The service cannot be reached.',
  timeout: 'The medium fell silent. Try again.',
  provider: 'The medium lost the connection to the other side.',
  invalid: 'That request could not be read. Check it and try again.',
  server: 'The spirits are restless — try again in a moment',
  bad_response: 'The spirits are restless — try again in a moment',
  rate_limited: 'Too many séances.',
  aborted: 'Séance cancelled.',
} as const;

function fail(error: MediumServiceError): {
  readonly ok: false;
  readonly error: MediumServiceError;
} {
  return { ok: false, error };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  callerSignal?: AbortSignal,
): Promise<{ readonly response: Response } | { readonly error: MediumServiceError }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_TIMEOUT_MS);
  const onCallerAbort = (): void => {
    controller.abort();
  };
  if (callerSignal?.aborted) controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { response };
  } catch {
    if (timedOut) return { error: { kind: 'timeout', message: MESSAGES.timeout } };
    if (callerSignal?.aborted) return { error: { kind: 'aborted', message: MESSAGES.aborted } };
    return { error: { kind: 'network', message: MESSAGES.network } };
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

async function errorFor(response: Response): Promise<MediumServiceError> {
  const body = readErrorBody(await readJson(response));
  switch (response.status) {
    case 429: {
      const seconds = body?.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS;
      return {
        kind: 'rate_limited',
        message: MESSAGES.rate_limited,
        retryAt: Date.now() + seconds * 1000,
      };
    }
    case 503: {
      const reason = body?.reason ?? 'not_configured';
      return { kind: 'unavailable', message: UNAVAILABLE_MESSAGES[reason], reason };
    }
    case 504:
      return { kind: 'timeout', message: MESSAGES.timeout };
    case 502:
      return { kind: 'provider', message: MESSAGES.provider };
    case 422:
      return { kind: 'invalid', message: MESSAGES.invalid };
    default:
      return { kind: 'server', message: MESSAGES.server };
  }
}

export async function summon(
  body: SummonRequest,
  signal?: AbortSignal,
): Promise<Result<SummonResponse, MediumServiceError>> {
  const sent = await fetchWithTimeout(
    '/api/medium/summon',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: body.request, exampleId: body.exampleId }),
    },
    signal,
  );
  if ('error' in sent) return fail(sent.error);
  if (!sent.response.ok) return fail(await errorFor(sent.response));

  const data = await readJson(sent.response);
  if (!isSummonResponse(data)) {
    return fail({ kind: 'bad_response', message: MESSAGES.bad_response });
  }
  return { ok: true, value: data };
}

export async function getMediumStatus(): Promise<Result<MediumStatus, MediumServiceError>> {
  const sent = await fetchWithTimeout('/api/medium/status', { method: 'GET' });
  if ('error' in sent) return fail(sent.error);
  if (!sent.response.ok) return fail(await errorFor(sent.response));

  const data = await readJson(sent.response);
  if (!isMediumStatus(data)) return fail({ kind: 'bad_response', message: MESSAGES.bad_response });
  return { ok: true, value: data };
}
