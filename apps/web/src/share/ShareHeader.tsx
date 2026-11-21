import { CopyField } from '../components/CopyField';
import type { PublishLinks } from '../publish/guards';

export interface ShareHeaderProps {
  readonly pipeId: string;
  readonly name: string;
  readonly description: string;
  readonly links: PublishLinks;
  readonly running: boolean;
  /** Seconds to wait before Run works again after a rate limit; 0 when it works now. */
  readonly waitSeconds: number;
  readonly ageSeconds: number | null;
  readonly errorMessage: string | null;
  readonly onRun: () => void;
  readonly onCopied: () => void;
}

/** Name, description, Run and the ways to take the pipe elsewhere. All text is plain text. */
export function ShareHeader({
  pipeId,
  name,
  description,
  links,
  running,
  waitSeconds,
  ageSeconds,
  errorMessage,
  onRun,
  onCopied,
}: ShareHeaderProps) {
  return (
    <header className="bg-surface border-b border-raised px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-mist">Phantom Pipes</p>
          <h1
            data-testid="share-title"
            className="font-display text-lg font-bold text-bone break-words"
          >
            {name}
          </h1>
          {description && (
            <p data-testid="share-description" className="text-xs text-mist break-words">
              {description}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="share-run"
            disabled={running || waitSeconds > 0}
            onClick={onRun}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-pumpkin text-crypt disabled:opacity-50"
          >
            {running ? 'Running…' : 'Run'}
          </button>
          <a
            data-testid="share-copy"
            href={`/?copy=${encodeURIComponent(pipeId)}`}
            className="px-3 py-1.5 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone"
          >
            Open a copy
          </a>
        </div>
      </div>

      {running && (
        <p role="status" data-testid="share-status" className="text-xs text-mist">
          Running…
        </p>
      )}
      {ageSeconds !== null && !running && (
        <p data-testid="share-age" className="text-xs text-mist">
          As of {ageSeconds} {ageSeconds === 1 ? 'second' : 'seconds'} ago
        </p>
      )}
      {errorMessage !== null && (
        <p role="alert" data-testid="share-error" className="text-xs text-bloodText">
          {waitSeconds > 0
            ? `Too many runs. Try again in ${String(waitSeconds)} seconds.`
            : errorMessage}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <CopyField
          testId="share-link-json"
          copyTestId="share-copy-json"
          label="JSON feed"
          value={links.json}
          onCopied={onCopied}
        />
        <CopyField
          testId="share-link-rss"
          copyTestId="share-copy-rss"
          label="RSS feed"
          value={links.rss}
          onCopied={onCopied}
        />
      </div>

      <p data-testid="share-readonly" className="text-[11px] text-mist">
        This page is read-only.
      </p>
    </header>
  );
}
