import { runPipe } from './client';
import { useRunStore } from './store';
import { useEditorStore } from '../editor/store';

let activeController: AbortController | null = null;

export function resetRunnerForTests(): void {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
}

export async function runOnce(): Promise<void> {
  if (activeController) {
    activeController.abort();
  }

  const controller = new AbortController();
  activeController = controller;

  const { pipe, previewRevision } = useEditorStore.getState();
  useRunStore.getState().setRunning(previewRevision);

  const outcome = await runPipe(pipe, controller.signal);

  if (controller.signal.aborted) {
    return;
  }

  // Revision gate: if previewRevision changed while in flight, ignore response completely
  if (useEditorStore.getState().previewRevision !== previewRevision) {
    return;
  }

  if (activeController === controller) {
    activeController = null;
  }

  if (outcome.ok) {
    if (outcome.value.outcome === 'ok') {
      useRunStore.getState().setDone(outcome.value.result, previewRevision);
    } else {
      useRunStore.getState().setRejected(outcome.value.issues, previewRevision);
    }
    return;
  }

  if (outcome.error.kind === 'rate_limited') {
    useRunStore.getState().setCooldown(outcome.error);
  } else {
    useRunStore.getState().setFailed(outcome.error);
  }
}
