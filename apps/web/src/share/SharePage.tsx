import { useCallback, useEffect, useState } from 'react';
import { PipeCanvas } from '../components/canvas/PipeCanvas';
import { OutputRegion } from '../components/OutputRegion';
import { autoLayout } from '../editor/layout';
import { useEditorStore } from '../editor/store';
import { useSecondsLeft } from '../lib/useSecondsLeft';
import { validatePipe } from '../pipe/schema';
import { getPublished } from '../publish/client';
import type { PublishedPipe } from '../publish/guards';
import { useRunStore } from '../run/store';
import { useNarrowScreen } from '../theme/useNarrowScreen';
import { ShareHeader } from './ShareHeader';
import { runShared, useSharedRunStore } from './sharedRunner';

export interface SharePageProps {
  readonly id: string;
}

type Load =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly published: PublishedPipe }
  | { readonly phase: 'gone' }
  | { readonly phase: 'unavailable'; readonly message: string };

const GONE = 'This pipe has been laid to rest.';
const UNREADABLE = 'This pipe could not be read.';

/** Published pipes are unlisted: ask search engines to stay away while this page is shown. */
function useNoIndex(): void {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);
}

function announcementFor(load: Load, phase: string, count: number | null, error: string | null) {
  if (load.phase === 'loading') return 'Loading the pipe…';
  if (load.phase === 'gone') return GONE;
  if (load.phase === 'unavailable') return load.message;
  if (phase === 'running') return 'Running…';
  if (phase === 'done' && count !== null) return `Run finished: ${String(count)} items`;
  if (error !== null) return error;
  return `Loaded '${load.published.pipe.name}' with ${String(load.published.pipe.nodes.length)} nodes.`;
}

export function SharePage({ id }: SharePageProps) {
  useNoIndex();
  const narrowScreen = useNarrowScreen();
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  const phase = useRunStore((s) => s.phase);
  const result = useRunStore((s) => s.result);
  const serviceError = useRunStore((s) => s.serviceError);
  const info = useSharedRunStore((s) => s.info);
  const waitSeconds = useSecondsLeft(phase === 'cooldown' ? serviceError?.retryAt : undefined);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ phase: 'loading' });
    useRunStore.getState().reset();
    useSharedRunStore.getState().setInfo(null);

    void getPublished(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted) return;
      if (!outcome.ok) {
        setLoad(
          outcome.error.kind === 'gone'
            ? { phase: 'gone' }
            : { phase: 'unavailable', message: outcome.error.message },
        );
        return;
      }
      // A document from outside is checked before it reaches the canvas.
      if (validatePipe(outcome.value.pipe).length > 0) {
        setLoad({ phase: 'unavailable', message: UNREADABLE });
        return;
      }
      const pipe = outcome.value.pipe;
      // Origin `example`: it is never saved as the visitor's own draft.
      useEditorStore
        .getState()
        .replaceDocument({ pipe, layout: autoLayout(pipe) }, { origin: 'example' });
      setLoad({ phase: 'ready', published: outcome.value });
    });
    return () => {
      controller.abort();
    };
  }, [id, attempt]);

  const handleRun = useCallback(() => {
    void runShared(id).then((error) => {
      if (error?.kind === 'gone') setLoad({ phase: 'gone' });
    });
  }, [id]);

  const errorMessage =
    phase === 'failed' || phase === 'cooldown' ? (serviceError?.message ?? null) : null;
  const announcement = copied
    ? 'Copied'
    : announcementFor(load, phase, result?.output.length ?? null, errorMessage);

  return (
    <div className="min-h-screen bg-crypt text-bone flex flex-col font-sans">
      {load.phase === 'loading' && (
        <p data-testid="share-loading" className="p-6 text-sm text-mist">
          Loading the pipe…
        </p>
      )}

      {load.phase === 'gone' && (
        <main data-testid="share-gone" className="p-6 space-y-3">
          <h1 className="font-display text-lg font-bold">{GONE}</h1>
          <a href="/" className="text-sm text-ectoplasm underline">
            Back to Phantom Pipes
          </a>
        </main>
      )}

      {load.phase === 'unavailable' && (
        <main data-testid="share-unavailable" className="p-6 space-y-3">
          <h1 className="font-display text-lg font-bold">The crypt is out of reach</h1>
          <p className="text-sm text-mist">{load.message}</p>
          <button
            type="button"
            onClick={() => {
              setAttempt((n) => n + 1);
            }}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-pumpkin text-crypt"
          >
            Try again
          </button>
        </main>
      )}

      {load.phase === 'ready' && (
        <>
          <ShareHeader
            pipeId={load.published.id}
            name={load.published.pipe.name}
            description={load.published.pipe.description ?? ''}
            links={load.published.links}
            running={phase === 'running'}
            waitSeconds={waitSeconds}
            ageSeconds={info?.ageSeconds ?? null}
            errorMessage={errorMessage}
            onRun={handleRun}
            onCopied={() => {
              setCopied(true);
              setTimeout(() => {
                setCopied(false);
              }, 1500);
            }}
          />
          {/* Same wrapper as the editor: the graph needs a definite height to fill. */}
          <div className="flex-1 flex overflow-hidden">
            <main className="flex-1 flex flex-col overflow-hidden">
              <PipeCanvas viewOnly />
              <OutputRegion mobileSheet={narrowScreen} />
            </main>
          </div>
        </>
      )}

      <div role="status" aria-live="polite" className="sr-only" data-testid="share-announcer">
        {announcement}
      </div>
    </div>
  );
}
