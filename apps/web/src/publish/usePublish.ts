import { useCallback } from 'react';
import { useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import { publish } from './client';
import { saveKey } from './keys';
import { usePublishStore } from './store';

let nextPublishId = 0;

/** Publish the pipe on the canvas: send it, keep the key, remember the id, tell the reader. */
export function usePublish(): () => Promise<void> {
  return useCallback(async () => {
    const { dispatch, announce, machine } = usePublishStore.getState();
    if (machine.phase === 'publishing') return;

    nextPublishId += 1;
    const publishId = nextPublishId;
    dispatch({ type: 'submit', publishId });
    announce('Publishing…');

    const outcome = await publish(useEditorStore.getState().pipe);
    if (!outcome.ok) {
      dispatch({ type: 'failed', publishId, error: outcome.error });
      announce(outcome.error.message);
      if (outcome.error.kind === 'refused' && outcome.error.issues) {
        const revision = useEditorStore.getState().previewRevision;
        useRunStore.getState().setRejected(outcome.error.issues, revision);
      }
      return;
    }

    const { keyKept } = saveKey(
      outcome.value.id,
      outcome.value.manageKey,
      outcome.value.publishedAt,
    );
    useEditorStore.getState().setPublished({ id: outcome.value.id });
    dispatch({ type: 'done', publishId, result: outcome.value, keyKept });
    announce('Published. Three links are ready.');
  }, []);
}
