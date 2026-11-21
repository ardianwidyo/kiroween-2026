import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '../editor/store';
import { useSecondsLeft } from '../lib/useSecondsLeft';
import { runLocalChecks } from '../pipe/checks';
import { getPublished } from '../publish/client';
import type { PublishLinks } from '../publish/guards';
import { forgetKey, readKey, saveKey } from '../publish/keys';
import { usePublishStore } from '../publish/store';
import { usePublish } from '../publish/usePublish';
import { ConfirmDialog } from './ConfirmDialog';
import { CopyField } from './CopyField';

const BUTTON =
  'px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone disabled:opacity-50';
const PRIMARY = 'px-3 py-1 text-xs font-semibold rounded bg-pumpkin text-crypt disabled:opacity-50';
const KEY_LOST =
  'This pipe was published from another browser, or its key was lost. You can publish a new copy instead.';
const KEY_NOTE = 'Keep this key. It lets you update or unpublish.';
const KEY_NOT_KEPT = 'Your browser could not keep this key, so copy it now.';
const GONE = 'This pipe has been laid to rest.';
const UPDATE_CONFIRM =
  'Replace the published version? The old version will no longer be available.';
const UNPUBLISH_CONFIRM = 'Lay this pipe to rest? Its three links will stop working.';

const BUSY_TEXT = {
  publishing: 'Publishing…',
  updating: 'Updating…',
  unpublishing: 'Laying the pipe to rest…',
} as const;

const LINK_ROWS: readonly { readonly name: keyof PublishLinks; readonly label: string }[] = [
  { name: 'page', label: 'Page' },
  { name: 'json', label: 'JSON feed' },
  { name: 'rss', label: 'RSS feed' },
];

type Confirming = 'update' | 'unpublish' | null;

function hasSource(types: readonly string[]): boolean {
  return types.some((type) => type.startsWith('source.'));
}

interface LinkRowsProps {
  readonly links: PublishLinks;
  readonly onCopied: () => void;
}

function LinkRows({ links, onCopied }: LinkRowsProps) {
  return (
    <div className="space-y-2">
      {LINK_ROWS.map((row) => (
        <CopyField
          key={row.name}
          testId={`publish-link-${row.name}`}
          copyTestId={`publish-copy-${row.name}`}
          label={row.label}
          value={links[row.name]}
          onCopied={onCopied}
        />
      ))}
    </div>
  );
}

interface KeyEntryProps {
  readonly pipeId: string;
  readonly onSaved: () => void;
}

/** "Manage from another browser": paste the key of the open published pipe to keep it here. */
function KeyEntry({ pipeId, onSaved }: KeyEntryProps) {
  const [text, setText] = useState('');
  const inputId = useId();
  const trimmed = text.trim();
  return (
    <div className="space-y-1 border-t border-raised pt-2">
      <label htmlFor={inputId} className="text-xs text-mist">
        Manage from another browser: enter the key
      </label>
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="password"
          autoComplete="off"
          data-testid="publish-key-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
          className="flex-1 min-w-0 bg-raised text-bone border border-mist/40 rounded px-2 py-1 text-xs"
        />
        <button
          type="button"
          data-testid="publish-key-save"
          disabled={trimmed === ''}
          onClick={() => {
            saveKey(pipeId, trimmed);
            setText('');
            onSaved();
          }}
          className={BUTTON}
        >
          Use this key
        </button>
      </div>
    </div>
  );
}

export function PublishMenu() {
  const pipe = useEditorStore((s) => s.pipe);
  const published = useEditorStore((s) => s.published);
  const setPublished = useEditorStore((s) => s.setPublished);
  const machine = usePublishStore((s) => s.machine);
  const announcement = usePublishStore((s) => s.announcement);
  const dispatch = usePublishStore((s) => s.dispatch);
  const announce = usePublishStore((s) => s.announce);
  const actions = usePublish();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [, setKeyRevision] = useState(0);
  const reasonId = useId();
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const wasOpen = useRef(false);

  const reason = useMemo(() => {
    // The missing source comes first: on an empty pipe it is the useful hint, not "fix problems".
    if (!hasSource(pipe.nodes.map((node) => node.type))) return 'Add a source node first.';
    if (runLocalChecks(pipe).length > 0) return 'Fix the problems on the canvas first.';
    return null;
  }, [pipe]);

  // A result about another document must not stay on screen.
  useEffect(() => {
    const foreign =
      (machine.phase === 'published' && published?.id !== machine.result.id) ||
      (machine.phase === 'managing' && published === null);
    if (foreign) dispatch({ type: 'reset' });
  }, [machine, published, dispatch]);

  // Read on every render (cheap): saving a key changes state, which redraws the panel.
  const manageKey = published === null ? null : readKey(published.id);
  const isManaged = published !== null && manageKey !== null;
  const keyLost = published !== null && manageKey === null;

  // A published pipe with its key here: read its links from the service when the panel opens.
  const publishedId = published?.id;
  useEffect(() => {
    if (!open || publishedId === undefined || !isManaged || machine.phase !== 'idle') return;
    const controller = new AbortController();
    void getPublished(publishedId, controller.signal).then((outcome) => {
      if (controller.signal.aborted) return;
      if (outcome.ok) {
        dispatch({ type: 'links', links: outcome.value.links });
      } else if (outcome.error.kind === 'gone') {
        // Unpublished from somewhere else: this document is no longer published.
        forgetKey(publishedId);
        setPublished(null);
        announce(GONE);
      }
    });
    return () => {
      controller.abort();
    };
  }, [open, publishedId, isManaged, machine.phase, dispatch, setPublished, announce]);

  // Keyboard: focus goes into the panel when it opens and back to the button when it closes.
  useEffect(() => {
    if (open) {
      panelRef.current?.querySelector<HTMLElement>('button, input')?.focus();
    } else if (wasOpen.current) {
      openButtonRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  // The content swaps as a request finishes; keep focus in the panel rather than losing it.
  useEffect(() => {
    if (!open || panelRef.current === null) return;
    if (!panelRef.current.contains(document.activeElement)) {
      panelRef.current.querySelector<HTMLElement>('button, input')?.focus();
    }
  }, [open, machine.phase]);

  const retryAt = machine.phase === 'failed' ? machine.error.retryAt : undefined;
  const secondsLeft = useSecondsLeft(retryAt);
  const waiting = retryAt !== undefined && secondsLeft > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && confirming === null) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, confirming]);

  const busyPhase =
    machine.phase === 'publishing' ||
    machine.phase === 'updating' ||
    machine.phase === 'unpublishing'
      ? machine.phase
      : null;
  const justPublished = machine.phase === 'published';
  const copied = (): void => {
    announce('Copied');
  };
  let links: PublishLinks | null = null;
  if (machine.phase === 'published') links = machine.result.links;
  else if (machine.phase === 'managing') links = machine.links;

  return (
    <div className="relative">
      <button
        type="button"
        ref={openButtonRef}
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
          ref={panelRef}
          role="dialog"
          aria-label="Publish"
          className="absolute right-0 mt-1 z-40 w-96 max-w-[90vw] bg-surface border border-raised rounded-md p-3 space-y-3 text-bone shadow-pumpkin"
        >
          {busyPhase !== null && (
            <p role="status" data-testid="publish-status" className="text-xs text-mist">
              {BUSY_TEXT[busyPhase]}
            </p>
          )}

          {links !== null && <LinkRows links={links} onCopied={copied} />}

          {machine.phase === 'published' && (
            <>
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
            </>
          )}

          {machine.phase === 'managing' && machine.updated && (
            <p data-testid="publish-message" className="text-xs text-mist">
              Updated. The same three links now serve this version.
            </p>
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

          {busyPhase === null && !justPublished && (
            <div className="flex flex-wrap gap-2">
              {isManaged ? (
                <>
                  <button
                    type="button"
                    data-testid="publish-submit"
                    disabled={waiting}
                    onClick={() => {
                      setConfirming('update');
                    }}
                    className={PRIMARY}
                  >
                    Update
                  </button>
                  <button
                    type="button"
                    data-testid="publish-unpublish"
                    onClick={() => {
                      setConfirming('unpublish');
                    }}
                    className={BUTTON}
                  >
                    Unpublish
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="publish-submit"
                  disabled={waiting}
                  onClick={() => {
                    void actions.publish();
                  }}
                  className={PRIMARY}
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

          {published !== null && busyPhase === null && (
            <>
              {isManaged && !justPublished && (
                <CopyField
                  testId="publish-key"
                  copyTestId="publish-copy-key"
                  label="Manage key"
                  value={manageKey}
                  onCopied={copied}
                />
              )}
              <KeyEntry
                pipeId={published.id}
                onSaved={() => {
                  setKeyRevision((n) => n + 1);
                  dispatch({ type: 'reset' });
                }}
              />
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirming === 'update'}
        title="Update the published pipe?"
        message={UPDATE_CONFIRM}
        confirmLabel="Update"
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          setConfirming(null);
          void actions.update();
        }}
      />
      <ConfirmDialog
        open={confirming === 'unpublish'}
        title="Unpublish this pipe?"
        message={UNPUBLISH_CONFIRM}
        confirmLabel="Unpublish"
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          setConfirming(null);
          void actions.unpublish();
        }}
      />
    </div>
  );
}
