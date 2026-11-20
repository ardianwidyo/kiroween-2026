import { create } from 'zustand';
import { useEditorStore } from '../editor/store';
import { runPublished, type PublishServiceError } from '../publish/client';
import type { ServiceError } from '../run/client';
import { useRunStore } from '../run/store';

export interface SharedRunInfo {
  /** When the shared snapshot was made. */
  readonly producedAt: string;
  /** How old it was when it reached this page. */
  readonly ageSeconds: number;
}

export interface SharedRunState {
  readonly info: SharedRunInfo | null;
  setInfo: (info: SharedRunInfo | null) => void;
}

export const useSharedRunStore = create<SharedRunState>()((set) => ({
  info: null,
  setInfo: (info) => {
    set({ info });
  },
}));

let activeController: AbortController | null = null;

export function resetSharedRunnerForTests(): void {
  activeController?.abort();
  activeController = null;
  useSharedRunStore.getState().setInfo(null);
}

/** The run store speaks the editor's error kinds; map the share page's onto them. */
function toRunError(error: PublishServiceError): ServiceError {
  const kind = error.kind === 'rate_limited' || error.kind === 'network' ? error.kind : 'server';
  return {
    kind,
    message: error.message,
    ...(error.retryAt !== undefined ? { retryAt: error.retryAt } : {}),
  };
}

/**
 * Run the published pipe through the share endpoint into the run store. The latest run wins: a
 * result that arrives after a newer run started is dropped. Returns the error, if there was one
 * (the page needs to tell "gone" from the rest).
 */
export async function runShared(id: string): Promise<PublishServiceError | null> {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  const { previewRevision } = useEditorStore.getState();
  useRunStore.getState().setRunning(previewRevision);

  const outcome = await runPublished(id, controller.signal);
  if (controller.signal.aborted) return null;
  if (activeController === controller) activeController = null;

  if (outcome.ok) {
    useRunStore.getState().setDone(outcome.value.result, previewRevision);
    useSharedRunStore.getState().setInfo({
      producedAt: outcome.value.producedAt,
      ageSeconds: outcome.value.ageSeconds,
    });
    return null;
  }

  if (outcome.error.kind === 'rate_limited') {
    useRunStore.getState().setCooldown(toRunError(outcome.error));
  } else {
    useRunStore.getState().setFailed(toRunError(outcome.error));
  }
  return outcome.error;
}
