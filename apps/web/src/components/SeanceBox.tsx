import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { getMediumStatus, UNAVAILABLE_MESSAGES } from '../medium/client';
import type { MediumStatus } from '../medium/guards';
import type { SummonState } from '../medium/machine';
import { useMediumStore } from '../medium/store';
import { useSummon } from '../medium/useSummon';
import { ConfirmDialog } from './ConfirmDialog';

const DEFAULT_MAX_LENGTH = 1000;
const COUNTER_FROM = 800;
const STATUS_STALE_MS = 60_000;
const STATUS_KEY = ['medium-status'] as const;

/** An outcome that means the medium's availability may have just changed. */
function changedAvailability(state: SummonState): boolean {
  if (state.phase === 'placed') return state.result.savedAnswer;
  if (state.phase !== 'failed') return false;
  const kind = state.error.kind;
  return kind === 'timeout' || kind === 'provider' || kind === 'unavailable';
}

function secondsUntil(retryAt: number): number {
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

/** Seconds left until `retryAt`, ticking once a second. 0 when there is nothing to wait for. */
function useCountdown(retryAt: number | undefined): number {
  const [left, setLeft] = useState(() => (retryAt === undefined ? 0 : secondsUntil(retryAt)));
  useEffect(() => {
    if (retryAt === undefined) {
      setLeft(0);
      return;
    }
    setLeft(secondsUntil(retryAt));
    const id = setInterval(() => {
      setLeft(secondsUntil(retryAt));
    }, 1000);
    return () => {
      clearInterval(id);
    };
  }, [retryAt]);
  return left;
}

function failureText(state: SummonState, waitSeconds: number): string | null {
  if (state.phase === 'declined') return state.reason;
  if (state.phase !== 'failed') return null;
  const error = state.error;
  if (error.kind === 'rate_limited' && waitSeconds > 0) {
    return `Too many séances. Try again in ${waitSeconds} seconds.`;
  }
  return error.message;
}

function statusReason(status: MediumStatus | undefined): string | null {
  if (!status || status.available) return null;
  return UNAVAILABLE_MESSAGES[status.reason ?? 'not_configured'];
}

export function SeanceBox() {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const queryClient = useQueryClient();
  const { machine, submitSummon, cancelSummon, confirmPlacement, declinePlacement, resetSummon } =
    useSummon();
  const exampleId = useMediumStore((s) => s.exampleId);
  const setExampleId = useMediumStore((s) => s.setExampleId);
  const announcement = useMediumStore((s) => s.announcement);

  const { data: status } = useQuery({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const res = await getMediumStatus();
      return res.ok ? res.value : null;
    },
    staleTime: STATUS_STALE_MS,
  });

  // After an outage (or a saved answer standing in for the medium) the cached status is
  // stale: read it again so typed requests are blocked and the reason is shown at once.
  useEffect(() => {
    if (changedAvailability(machine)) {
      void queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    }
  }, [machine, queryClient]);

  const retryAt =
    machine.phase === 'failed' && machine.error.kind === 'rate_limited'
      ? machine.error.retryAt
      : undefined;
  const waitSeconds = useCountdown(retryAt);

  const maxLength = status?.maxRequestLength ?? DEFAULT_MAX_LENGTH;
  const trimmed = text.trim();
  const busy = machine.phase === 'summoning' || machine.phase === 'confirming';
  const example = status?.examples.find((candidate) => candidate.id === exampleId);
  const isUnchangedExample = example !== undefined && example.request.trim() === trimmed;
  const unavailableText = statusReason(status ?? undefined);
  const blockedByStatus = unavailableText !== null && !isUnchangedExample;
  const canSummon = trimmed.length > 0 && !busy && !blockedByStatus && waitSeconds === 0;
  const message = failureText(machine, waitSeconds);

  const submit = () => {
    if (canSummon) submitSummon(trimmed, isUnchangedExample ? exampleId : null);
  };

  const handleChange = (value: string) => {
    setText(value);
    resetSummon();
    if (example && example.request.trim() !== value.trim()) setExampleId(null);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  };

  const chooseExample = (id: string, request: string) => {
    setText(request);
    setExampleId(id);
    resetSummon();
    inputRef.current?.focus();
  };

  const remaining = maxLength - text.length;

  return (
    <section
      aria-label="Séance"
      className="bg-surface border-b border-raised px-4 py-3 flex flex-col gap-2"
    >
      <form
        role="search"
        aria-label="Séance"
        className="flex flex-wrap items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor="seance-input" className="sr-only">
          Describe the pipe you want
        </label>
        <textarea
          id="seance-input"
          data-testid="seance-input"
          ref={inputRef}
          rows={2}
          maxLength={maxLength}
          value={text}
          disabled={busy}
          placeholder="Describe the pipe you want, in plain English…"
          onChange={(event) => {
            handleChange(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          className="flex-1 min-w-[16rem] bg-raised text-bone border border-mist/40 rounded px-2 py-1 text-sm"
        />
        <div className="flex items-center gap-2">
          <button
            type="submit"
            data-testid="seance-summon"
            disabled={!canSummon}
            className="px-3 py-1.5 text-sm rounded bg-ectoplasm text-crypt font-semibold disabled:opacity-50"
          >
            Summon
          </button>
          {machine.phase === 'summoning' && (
            <button
              type="button"
              data-testid="seance-cancel"
              onClick={cancelSummon}
              className="px-3 py-1.5 text-sm rounded bg-raised text-bone border border-mist/40"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {text.length >= COUNTER_FROM && (
        <p data-testid="seance-counter" aria-live="polite" className="text-xs text-mist">
          {remaining} characters left
        </p>
      )}

      {machine.phase === 'summoning' && (
        <p
          data-testid="seance-status"
          role="status"
          className="relative text-sm text-mist px-2 py-0.5 rounded overflow-hidden self-start"
        >
          {/* The fog is decoration on its own layer: it fades, the words never do. */}
          <span
            data-testid="seance-fog"
            aria-hidden="true"
            className="fog absolute inset-0 bg-crypt"
          />
          <span className="relative">Summoning…</span>
        </p>
      )}

      {unavailableText !== null && (
        <p data-testid="seance-unavailable" className="text-xs text-pumpkinText">
          {unavailableText}
        </p>
      )}

      {message !== null && (
        <p
          data-testid="seance-message"
          className="text-sm text-pumpkinText flex flex-wrap items-center gap-2"
        >
          <span>{message}</span>
          {machine.phase === 'failed' && (
            <button
              type="button"
              disabled={!canSummon}
              onClick={submit}
              className="px-2 py-0.5 text-xs rounded bg-raised text-bone border border-mist/40 disabled:opacity-50"
            >
              Try again
            </button>
          )}
          {machine.phase === 'declined' && (
            <button
              type="button"
              onClick={() => inputRef.current?.focus()}
              className="px-2 py-0.5 text-xs rounded bg-raised text-bone border border-mist/40"
            >
              Edit request
            </button>
          )}
        </p>
      )}

      {machine.phase === 'placed' && (
        <p data-testid="seance-caption" className="text-sm text-bone">
          <strong>{machine.result.name}</strong>
          {machine.result.savedAnswer && (
            <span className="ml-2 text-xs text-mist border border-mist/40 rounded px-1">
              Saved answer
            </span>
          )}
          <span className="block text-mist">{machine.result.description}</span>
          {machine.result.leftOut.map((note) => (
            <span key={note} className="block text-xs text-mist">
              Left out: {note}
            </span>
          ))}
        </p>
      )}

      {status && status.examples.length > 0 && (
        <ul aria-label="Example séances" className="flex flex-wrap gap-2">
          {status.examples.map((candidate) => (
            <li key={candidate.id}>
              <button
                type="button"
                data-testid={`seance-example-${candidate.id}`}
                disabled={busy}
                onClick={() => {
                  chooseExample(candidate.id, candidate.request);
                }}
                className="px-2 py-0.5 text-xs rounded bg-raised text-mist border border-mist/40 hover:border-bone max-w-[22rem] truncate"
              >
                {candidate.request}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="status" aria-live="polite" data-testid="seance-announcer" className="sr-only">
        {announcement}
      </div>

      <ConfirmDialog
        open={machine.phase === 'confirming'}
        title="Replace your pipe?"
        message="Replace your pipe with the summoned one? You can undo this afterwards."
        confirmLabel="Replace"
        onCancel={declinePlacement}
        onConfirm={confirmPlacement}
      />
    </section>
  );
}
