import { useEditorStore } from '../editor/store';
import { runLocalChecks } from '../pipe/checks';
import { runOnce } from './runner';
import { selectIsStale, useRunStore } from './store';

export const DEBOUNCE_MS = 800;
export const MIN_SPACING_MS = 3000;
export const COOLDOWN_MS = 60000;
export const BACKOFF_MAX_MS = 30000;

export function startScheduler(): () => void {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let cooldownTimerId: ReturnType<typeof setTimeout> | null = null;
  let lastRunStartMs = -Infinity;
  let backoffAttempt = 0;
  let lastSeenPreviewRevision = useEditorStore.getState().previewRevision;
  let lastSeenOrigin = useEditorStore.getState().lastOrigin;

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const clearCooldownTimer = () => {
    if (cooldownTimerId !== null) {
      clearTimeout(cooldownTimerId);
      cooldownTimerId = null;
    }
  };

  const armCooldownTimer = (retryAt?: number) => {
    clearCooldownTimer();
    const target = retryAt ?? Date.now() + COOLDOWN_MS;
    const wait = Math.max(0, target - Date.now());
    cooldownTimerId = setTimeout(() => {
      cooldownTimerId = null;
      useRunStore.getState().setIdle();
      const postCooldownEditor = useEditorStore.getState();
      const postCooldownRun = useRunStore.getState();
      if (
        postCooldownEditor.livePreview &&
        selectIsStale(postCooldownRun, postCooldownEditor.previewRevision)
      ) {
        executeScheduledRun();
      }
    }, wait);
  };

  const executeScheduledRun = () => {
    const latestEditor = useEditorStore.getState();
    if (!latestEditor.livePreview) return;
    if (!latestEditor.pipe.nodes.some((n) => n.type.startsWith('source.'))) {
      return;
    }
    if (runLocalChecks(latestEditor.pipe).length > 0) return;
    if (useRunStore.getState().phase === 'cooldown') return;

    lastRunStartMs = Date.now();
    const targetRev = latestEditor.previewRevision;

    void runOnce().then(() => {
      const afterRun = useRunStore.getState();
      const currEditor = useEditorStore.getState();

      if (afterRun.phase === 'done') {
        backoffAttempt = 0;
        return;
      }

      if (afterRun.phase === 'cooldown') {
        backoffAttempt = 0;
        armCooldownTimer(afterRun.serviceError?.retryAt);
        return;
      }

      if (afterRun.phase === 'rejected') {
        backoffAttempt = 0;
        return;
      }

      if (afterRun.phase === 'failed') {
        const kind = afterRun.serviceError?.kind;
        if (
          (kind === 'network' || kind === 'server' || kind === 'bad_response') &&
          currEditor.livePreview &&
          currEditor.previewRevision === targetRev
        ) {
          const backoffDelay = Math.min(BACKOFF_MAX_MS, 2000 * Math.pow(2, backoffAttempt));
          backoffAttempt += 1;
          scheduleRun(backoffDelay);
        }
      }
    });
  };

  const scheduleRun = (extraDelayMs = DEBOUNCE_MS) => {
    clearTimer();

    const editorState = useEditorStore.getState();
    if (!editorState.livePreview) {
      return;
    }

    const isEmpty = !editorState.pipe.nodes.some((n) => n.type.startsWith('source.'));
    if (isEmpty) {
      return;
    }

    const problems = runLocalChecks(editorState.pipe);
    if (problems.length > 0) {
      return;
    }

    const runState = useRunStore.getState();
    if (runState.phase === 'cooldown') {
      return;
    }

    const now = Date.now();
    const earliestBySpacing = lastRunStartMs + MIN_SPACING_MS;
    const targetTime = Math.max(now + extraDelayMs, earliestBySpacing);
    const waitMs = Math.max(0, targetTime - now);

    useRunStore.getState().setWaiting();

    timerId = setTimeout(() => {
      timerId = null;
      executeScheduledRun();
    }, waitMs);
  };

  const unsubscribeEditor = useEditorStore.subscribe((state) => {
    const revChanged = state.previewRevision !== lastSeenPreviewRevision;
    const originChanged = state.lastOrigin !== lastSeenOrigin;
    lastSeenPreviewRevision = state.previewRevision;
    lastSeenOrigin = state.lastOrigin;

    if (!revChanged) {
      if (!state.livePreview) {
        clearTimer();
      }
      return;
    }

    if (!state.dirtySinceLoad && originChanged) {
      clearTimer();
      return;
    }

    backoffAttempt = 0;
    scheduleRun(DEBOUNCE_MS);
  });

  let lastPhase = useRunStore.getState().phase;
  const unsubscribeRun = useRunStore.subscribe((state) => {
    if (state.phase === 'cooldown' && lastPhase !== 'cooldown') {
      clearTimer();
      armCooldownTimer(state.serviceError?.retryAt);
    }
    lastPhase = state.phase;
  });

  return () => {
    clearTimer();
    clearCooldownTimer();
    unsubscribeEditor();
    unsubscribeRun();
  };
}
