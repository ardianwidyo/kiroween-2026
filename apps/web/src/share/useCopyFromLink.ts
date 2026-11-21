import { useCallback, useEffect, useState } from 'react';
import { selectHasWorkToLose, useEditorStore } from '../editor/store';
import { validatePipe, type Pipe } from '../pipe/schema';
import { getPublished } from '../publish/client';
import { useRunStore } from '../run/store';

const COPY_PARAM = 'copy';
const PUBLISHED_ID = /^[a-z2-7]{12}$/;
export const COPY_GONE_TOAST = 'That pipe has been laid to rest';
const COPY_UNREADABLE_TOAST = 'That pipe could not be read';

/** The pipe id of a `?copy={id}` link, or null when the address has none (or a bad one). */
export function readCopyId(): string | null {
  const value = new URLSearchParams(window.location.search).get(COPY_PARAM);
  return value !== null && PUBLISHED_ID.test(value) ? value : null;
}

/** Take the parameter out of the address so that a reload does not open the copy again. */
function removeCopyParam(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(COPY_PARAM)) return;
  url.searchParams.delete(COPY_PARAM);
  window.history.replaceState(window.history.state, '', url);
}

export interface CopyFromLink {
  /** A copy waiting for the visitor's yes, because opening it would replace their work. */
  readonly pending: Pipe | null;
  readonly confirm: () => void;
  readonly cancel: () => void;
}

function showCopy(pipe: Pipe): void {
  useRunStore.getState().reset();
  useEditorStore.getState().copyDocument({ pipe });
}

/**
 * Open a copy of the published pipe `id` in the editor. Existing work is protected by a
 * confirmation first; a pipe that is gone only shows a toast and leaves the editor as it was.
 */
export function useCopyFromLink(id: string | null): CopyFromLink {
  const [pending, setPending] = useState<Pipe | null>(null);

  useEffect(() => {
    if (id === null) return;
    removeCopyParam();
    const controller = new AbortController();
    void getPublished(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted) return;
      const { setToast } = useEditorStore.getState();
      if (!outcome.ok) {
        setToast(outcome.error.kind === 'gone' ? COPY_GONE_TOAST : outcome.error.message);
        return;
      }
      if (validatePipe(outcome.value.pipe).length > 0) {
        setToast(COPY_UNREADABLE_TOAST);
        return;
      }
      if (selectHasWorkToLose(useEditorStore.getState())) {
        setPending(outcome.value.pipe);
      } else {
        showCopy(outcome.value.pipe);
      }
    });
    return () => {
      controller.abort();
    };
  }, [id]);

  const confirm = useCallback(() => {
    if (pending !== null) showCopy(pending);
    setPending(null);
  }, [pending]);
  const cancel = useCallback(() => {
    setPending(null);
  }, []);

  return { pending, confirm, cancel };
}
