import { useEffect, useId, useMemo, useState } from 'react';
import { useSecondsLeft } from '../lib/useSecondsLeft';
import { CopyField } from './CopyField';
import { useEditorStore } from '../editor/store';
import { runLocalChecks } from '../pipe/checks';
import { readKey } from '../publish/keys';
import { usePublishStore } from '../publish/store';
import { usePublish } from '../publish/usePublish';
import type { PublishLinks } from '../publish/guards';

const BUTTON =
  'px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone disabled:opacity-50';
const KEY_LOST =
  'This pipe was published from another browser, or its key was lost. You can publish a new copy instead.';
const KEY_NOTE = 'Keep this key. It lets you update or unpublish.';
const KEY_NOT_KEPT = 'Your browser could not keep this key, so copy it now.';

const LINK_ROWS: readonly { readonly name: keyof PublishLinks; readonly label: string }[] = [
  { name: 'page', label: 'Page' },
  { name: 'json', label: 'JSON feed' },
  { name: 'rss', label: 'RSS feed' },
];

function hasSource(types: readonly string[]): boolean {
  return types.some((type) => type.startsWith('source.'));
}

export function PublishMenu() {
  const pipe = useEditorStore((s) => s.pipe);
  const published = useEditorStore((s) => s.published);
  const machine = usePublishStore((s) => s.machine);
  const announcement = usePublishStore((s) => s.announcement);
  const dispatch = usePublishStore((s) => s.dispatch);
  const announce = usePublishStore((s) => s.announce);
  const publish = usePublish();
  const [open, setOpen] = useState(false);
  const reasonId = useId();

  const reason = useMemo(() => {
    // The missing source comes first: on an empty pipe it is the useful hint, not "fix problems".
    if (!hasSource(pipe.nodes.map((node) => node.type))) return 'Add a source node first.';
    if (runLocalChecks(pipe).length > 0) return 'Fix the problems on the canvas first.';
    return null;
  }, [pipe]);

  // A result about another document must not stay on screen.
  useEffect(() => {
    if (machine.phase === 'published' && published?.id !== machine.result.id) {
      dispatch({ type: 'reset' });
    }
  }, [machine, published, dispatch]);

  const retryAt = machine.phase === 'failed' ? machine.error.retryAt : undefined;
  const secondsLeft = useSecondsLeft(retryAt);
  const waiting = retryAt !== undefined && secondsLeft > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const keyLost = published !== null && readKey(published.id) === null;
  const canSubmit =
    machine.phase !== 'publishing' &&
    machine.phase !== 'published' &&
    (published === null || keyLost);
  const copied = (): void => {
    announce('Copied');
  };

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="publish-open"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={reason !== null}
        aria-describedby={reason !== null ? reasonId : undefined}
        onClick={() => {
          setOpen((v) => !v);
        }}
        className={BUTTON}
      >
        Publish
      </button>
      {reason !== null && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
      <div role="status" aria-live="polite" className="sr-only" data-testid="publish-announcer">
        {announcement}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Publish"
          className="absolute right-0 mt-1 z-40 w-96 max-w-[90vw] bg-surface border border-raised rounded-md p-3 space-y-3 text-bone shadow-pumpkin"
        >
          {machine.phase === 'publishing' && (
            <p role="status" data-testid="publish-status" className="text-xs text-mist">
              Publishing…
            </p>
          )}

          {machine.phase === 'published' && (
            <div className="space-y-2">
              {LINK_ROWS.map((row) => (
                <CopyField
                  key={row.name}
                  testId={`publish-link-${row.name}`}
                  copyTestId={`publish-copy-${row.name}`}
                  label={row.label}
                  value={machine.result.links[row.name]}
                  onCopied={copied}
                />
              ))}
              <CopyField
                testId="publish-key"
                copyTestId="publish-copy-key"
                label="Manage key"
                value={machine.result.manageKey}
                onCopied={copied}
              />
              <p data-testid="publish-message" className="text-xs text-mist">
                {machine.keyKept ? KEY_NOTE : KEY_NOT_KEPT}
              </p>
            </div>
          )}

          {machine.phase === 'failed' && (
            <p data-testid="publish-message" role="alert" className="text-xs text-bloodText">
              {waiting
                ? `Too many publications. Try again in ${String(secondsLeft)} seconds.`
                : machine.error.message}
            </p>
          )}

          {machine.phase === 'idle' && published !== null && (
            <p data-testid="publish-message" className="text-xs text-mist">
              {keyLost ? KEY_LOST : 'This pipe is published.'}
            </p>
          )}

          {canSubmit && (
            <button
              type="button"
              data-testid="publish-submit"
              disabled={waiting}
              onClick={() => {
                void publish();
              }}
              className="px-3 py-1 text-xs font-semibold rounded bg-pumpkin text-crypt disabled:opacity-50"
            >
              {published !== null
                ? 'Publish a new copy'
                : machine.phase === 'failed'
                  ? 'Try again'
                  : 'Publish'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
