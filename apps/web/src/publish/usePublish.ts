import { useMemo } from 'react';
import { useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import { publish, unpublish, updatePublished, type PublishServiceError } from './client';
import { forgetKey, readKey, saveKey } from './keys';
import { usePublishStore } from './store';

let nextPublishId = 0;

export interface PublishActions {
  readonly publish: () => Promise<void>;
  readonly update: () => Promise<void>;
  readonly unpublish: () => Promise<void>;
}

function begin(type: 'submit' | 'update' | 'unpublish', announcement: string): number | null {
  const { dispatch, announce, machine } = usePublishStore.getState();
  if (
    machine.phase === 'publishing' ||
    machine.phase === 'updating' ||
    machine.phase === 'unpublishing'
  ) {
    return null;
  }
  nextPublishId += 1;
  dispatch({ type, publishId: nextPublishId });
  announce(announcement);
  return nextPublishId;
}

function fail(publishId: number, error: PublishServiceError): void {
  const { dispatch, announce } = usePublishStore.getState();
  dispatch({ type: 'failed', publishId, error });
  announce(error.message);
}

async function publishNew(): Promise<void> {
  const publishId = begin('submit', 'Publishing…');
  if (publishId === null) return;

  const outcome = await publish(useEditorStore.getState().pipe);
  if (!outcome.ok) {
    fail(publishId, outcome.error);
    if (outcome.error.kind === 'refused' && outcome.error.issues) {
      const revision = useEditorStore.getState().previewRevision;
      useRunStore.getState().setRejected(outcome.error.issues, revision);
    }
    return;
  }

  const { keyKept } = saveKey(outcome.value.id, outcome.value.manageKey, outcome.value.publishedAt);
  useEditorStore.getState().setPublished({ id: outcome.value.id });
  const { dispatch, announce } = usePublishStore.getState();
  dispatch({ type: 'done', publishId, result: outcome.value, keyKept });
  announce('Published. Three links are ready.');
}

/** The id and key of the published document, or null when this browser cannot manage it. */
function managedTarget(): { readonly id: string; readonly key: string } | null {
  const published = useEditorStore.getState().published;
  const key = published === null ? null : readKey(published.id);
  return published !== null && key !== null ? { id: published.id, key } : null;
}

async function updateInPlace(): Promise<void> {
  const target = managedTarget();
  if (target === null) return;
  const publishId = begin('update', 'Updating…');
  if (publishId === null) return;

  const outcome = await updatePublished(target.id, useEditorStore.getState().pipe, target.key);
  if (!outcome.ok) {
    fail(publishId, outcome.error);
    return;
  }
  const { dispatch, announce } = usePublishStore.getState();
  dispatch({ type: 'updated', publishId, links: outcome.value.links });
  announce('Updated.');
}

async function layToRest(): Promise<void> {
  const target = managedTarget();
  if (target === null) return;
  const publishId = begin('unpublish', 'Laying the pipe to rest…');
  if (publishId === null) return;

  const outcome = await unpublish(target.id, target.key);
  if (!outcome.ok) {
    fail(publishId, outcome.error);
    return;
  }
  forgetKey(target.id);
  useEditorStore.getState().setPublished(null);
  const { dispatch, announce } = usePublishStore.getState();
  dispatch({ type: 'unpublished', publishId });
  announce('Laid to rest.');
}

/** Publish, update and unpublish the pipe on the canvas. The key is sent only in a header. */
export function usePublish(): PublishActions {
  return useMemo(() => ({ publish: publishNew, update: updateInPlace, unpublish: layToRest }), []);
}
