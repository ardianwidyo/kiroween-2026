import { create } from 'zustand';
import { temporal } from 'zundo';
import type { NodeType, Pipe } from '../pipe/schema';
import { saveDraft } from './draft';
import { autoLayout, type Layout } from './layout';
import * as ops from './ops';

export type Selection =
  | { readonly kind: 'node'; readonly id: string }
  | { readonly kind: 'edge'; readonly from: string; readonly to: string }
  | null;

export interface EditorDoc {
  readonly pipe: Pipe;
  readonly layout: Layout;
}

export type DocumentOrigin = 'default' | 'seance' | 'draft' | 'import' | 'example' | 'new';

export interface PublishedRef {
  readonly id: string;
}

export function createEmptyPipe(): Pipe {
  return {
    schemaVersion: 1,
    id: 'untitled-pipe',
    name: 'Untitled Pipe',
    description: '',
    nodes: [{ id: 'out', type: 'output', label: 'Resurrection', config: {} }],
    edges: [],
  };
}

export interface EditorState {
  readonly pipe: Pipe;
  readonly layout: Layout;
  readonly selection: Selection;
  readonly revision: number;
  readonly previewRevision: number;
  readonly livePreview: boolean;
  readonly dirtySinceLoad: boolean;
  readonly lastOrigin: DocumentOrigin;
  readonly materializeToken: number;
  readonly toast: string | null;
  readonly restoredAt: string | null;
  readonly storageWarning: boolean;
  /** The published copy of this document, if it has one. Undo and redo do not touch it. */
  readonly published: PublishedRef | null;
  readonly focusedFieldRequest: {
    readonly nodeId: string;
    readonly fieldKey: string;
    readonly hint?: string;
    readonly nonce: number;
  } | null;

  replaceDocument: (
    doc: EditorDoc,
    options?: {
      readonly origin?: DocumentOrigin;
      readonly livePreview?: boolean;
      readonly restoredAt?: string | null;
      readonly preserveToast?: boolean;
      /** Only used for origin `draft`, which restores it; every other origin clears it. */
      readonly published?: PublishedRef | null;
    },
  ) => void;
  setPublished: (value: PublishedRef | null) => void;
  /**
   * Show a summoned pipe. Unlike replaceDocument this keeps the undo history, so one
   * undo brings the previous document back.
   */
  summonDocument: (doc: { readonly pipe: Pipe }) => void;
  /**
   * Show a copy of a published pipe. Like summonDocument the undo history is kept, so one undo
   * brings the previous document back; the copy is not linked to the published one.
   */
  copyDocument: (doc: { readonly pipe: Pipe }) => void;
  commit: (nextDoc: EditorDoc, options: { readonly pipeChanged: boolean }) => void;
  select: (selection: Selection) => void;
  setLivePreview: (enabled: boolean) => void;
  setToast: (message: string | null) => void;
  setStorageWarning: (warn: boolean) => void;
  setPipeName: (name: string) => void;
  requestFieldFocus: (nodeId: string, fieldKey: string, hint?: string) => void;
  clearFieldFocus: () => void;

  // Wrapped editor operations (T047)
  addNode: (
    nodeType: NodeType,
    position?: { readonly x: number; readonly y: number },
  ) => string | null;
  removeNode: (id: string) => boolean;
  duplicateNode: (id: string) => string | null;
  updateConfig: (id: string, config: Readonly<Record<string, unknown>>) => boolean;
  relabel: (id: string, label: string) => boolean;
  renameNode: (id: string, newId: string) => boolean;
  addEdge: (from: string, to: string) => boolean;
  removeEdge: (from: string, to: string) => boolean;
  reorderMergeInputs: (mergeId: string, orderedFromIds: readonly string[]) => boolean;
  moveNode: (id: string, position: { readonly x: number; readonly y: number }) => boolean;
  tidyLayout: () => void;

  undo: () => void;
  redo: () => void;
}

const initialPipe = createEmptyPipe();
const initialLayout = autoLayout(initialPipe);

function sanitizeLayoutForPipe(pipe: Pipe, layout: Layout): Layout {
  const validIds = new Set(pipe.nodes.map((n) => n.id));
  const cleaned: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const [key, pos] of Object.entries(layout)) {
    if (validIds.has(key) && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      cleaned[key] = { x: pos.x, y: pos.y };
    }
  }
  return autoLayout(pipe, cleaned);
}

export const useEditorStore = create<EditorState>()(
  temporal(
    (set, get) => ({
      pipe: initialPipe,
      layout: initialLayout,
      selection: null,
      revision: 0,
      previewRevision: 0,
      livePreview: true,
      dirtySinceLoad: false,
      lastOrigin: 'default',
      materializeToken: 0,
      toast: null,
      restoredAt: null,
      storageWarning: false,
      published: null,
      focusedFieldRequest: null,

      setPublished: (published) => {
        // The revision moves too, so the draft autosave notices.
        set((state) => ({ published, revision: state.revision + 1 }));
      },

      replaceDocument: (doc, options) => {
        const nextLayout = sanitizeLayoutForPipe(doc.pipe, doc.layout);
        const origin = options?.origin ?? 'default';
        set((state) => ({
          pipe: structuredClone(doc.pipe),
          layout: nextLayout,
          selection: null,
          revision: state.revision + 1,
          previewRevision: state.previewRevision + 1,
          livePreview: options?.livePreview ?? state.livePreview,
          dirtySinceLoad: false,
          lastOrigin: origin,
          materializeToken:
            origin === 'seance' ? state.materializeToken + 1 : state.materializeToken,
          restoredAt: options?.restoredAt ?? null,
          toast: options?.preserveToast ? state.toast : null,
          published: origin === 'draft' ? (options?.published ?? null) : null,
        }));
        useEditorStore.temporal.getState().clear();
      },

      summonDocument: (doc) => {
        const pipe = structuredClone(doc.pipe);
        set((state) => ({
          pipe,
          layout: sanitizeLayoutForPipe(pipe, {}),
          selection: null,
          revision: state.revision + 1,
          previewRevision: state.previewRevision + 1,
          dirtySinceLoad: true,
          lastOrigin: 'seance',
          materializeToken: state.materializeToken + 1,
          restoredAt: null,
          toast: null,
          published: null,
        }));
      },

      copyDocument: (doc) => {
        const pipe = structuredClone(doc.pipe);
        set((state) => ({
          pipe,
          layout: sanitizeLayoutForPipe(pipe, {}),
          selection: null,
          revision: state.revision + 1,
          previewRevision: state.previewRevision + 1,
          dirtySinceLoad: true,
          lastOrigin: 'import',
          restoredAt: null,
          toast: null,
          published: null,
        }));
      },

      commit: (nextDoc, { pipeChanged }) => {
        const validIds = new Set(nextDoc.pipe.nodes.map((n) => n.id));
        const cleanedLayout: Record<string, { readonly x: number; readonly y: number }> = {};
        for (const [k, v] of Object.entries(nextDoc.layout)) {
          if (validIds.has(k) && Number.isFinite(v.x) && Number.isFinite(v.y)) {
            cleanedLayout[k] = { x: v.x, y: v.y };
          }
        }
        set((state) => {
          let nextSelection = state.selection;
          if (nextSelection?.kind === 'node' && !validIds.has(nextSelection.id)) {
            nextSelection = null;
          }
          return {
            pipe: structuredClone(nextDoc.pipe),
            layout: cleanedLayout,
            selection: nextSelection,
            revision: state.revision + 1,
            previewRevision: pipeChanged ? state.previewRevision + 1 : state.previewRevision,
            dirtySinceLoad: true,
            restoredAt: null,
            toast: null,
          };
        });
      },

      select: (selection) => {
        set({ selection });
      },

      setLivePreview: (enabled) => {
        set((state) => ({
          livePreview: enabled,
          revision: state.revision + 1,
        }));
      },

      setToast: (message) => {
        set({ toast: message });
      },

      setStorageWarning: (warn) => {
        set({ storageWarning: warn });
      },

      setPipeName: (name) => {
        const trimmed = name.slice(0, 80);
        if (!trimmed) return;
        const current = get();
        const slug = trimmed
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 64);
        const nextPipe: Pipe = {
          ...current.pipe,
          id: slug || current.pipe.id,
          name: trimmed,
        };
        get().commit({ pipe: nextPipe, layout: current.layout }, { pipeChanged: true });
      },

      requestFieldFocus: (nodeId, fieldKey, hint) => {
        set((state) => ({
          selection: { kind: 'node', id: nodeId },
          focusedFieldRequest: {
            nodeId,
            fieldKey,
            ...(hint !== undefined ? { hint } : {}),
            nonce: (state.focusedFieldRequest?.nonce ?? 0) + 1,
          },
        }));
      },

      clearFieldFocus: () => {
        set({ focusedFieldRequest: null });
      },

      addNode: (nodeType, position) => {
        const current = get();
        const res = ops.addNode({ pipe: current.pipe, layout: current.layout }, nodeType, position);
        if (!res.ok) {
          set({ toast: res.message });
          return null;
        }
        get().commit(res.value, { pipeChanged: true });
        if (res.addedNodeId) {
          set({ selection: { kind: 'node', id: res.addedNodeId } });
        }
        return res.addedNodeId ?? null;
      },

      removeNode: (id) => {
        const current = get();
        const res = ops.removeNode({ pipe: current.pipe, layout: current.layout }, id);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      duplicateNode: (id) => {
        const current = get();
        const res = ops.duplicateNode({ pipe: current.pipe, layout: current.layout }, id);
        if (!res.ok) {
          set({ toast: res.message });
          return null;
        }
        get().commit(res.value, { pipeChanged: true });
        if (res.addedNodeId) {
          set({ selection: { kind: 'node', id: res.addedNodeId } });
        }
        return res.addedNodeId ?? null;
      },

      updateConfig: (id, config) => {
        const current = get();
        const res = ops.updateConfig({ pipe: current.pipe, layout: current.layout }, id, config);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      relabel: (id, label) => {
        const current = get();
        const res = ops.relabel({ pipe: current.pipe, layout: current.layout }, id, label);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      renameNode: (id, newId) => {
        const current = get();
        const res = ops.renameNode({ pipe: current.pipe, layout: current.layout }, id, newId);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        set((state) => ({
          selection:
            state.selection?.kind === 'node' && state.selection.id === id
              ? { kind: 'node', id: newId }
              : state.selection,
        }));
        return true;
      },

      addEdge: (from, to) => {
        const current = get();
        const res = ops.addEdge({ pipe: current.pipe, layout: current.layout }, from, to);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      removeEdge: (from, to) => {
        const current = get();
        const res = ops.removeEdge({ pipe: current.pipe, layout: current.layout }, from, to);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      reorderMergeInputs: (mergeId, orderedFromIds) => {
        const current = get();
        const res = ops.reorderMergeInputs(
          { pipe: current.pipe, layout: current.layout },
          mergeId,
          orderedFromIds,
        );
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: true });
        return true;
      },

      moveNode: (id, position) => {
        const current = get();
        const res = ops.moveNode({ pipe: current.pipe, layout: current.layout }, id, position);
        if (!res.ok) {
          set({ toast: res.message });
          return false;
        }
        get().commit(res.value, { pipeChanged: false });
        return true;
      },

      tidyLayout: () => {
        const current = get();
        const res = ops.tidyLayout({
          pipe: current.pipe,
          layout: current.layout,
        });
        if (res.ok) {
          get().commit(res.value, { pipeChanged: false });
        }
      },

      undo: () => {
        const temporalState = useEditorStore.temporal.getState();
        if (temporalState.pastStates.length === 0) return;
        const prevPipeJson = JSON.stringify(get().pipe);
        temporalState.undo();
        const nextPipeJson = JSON.stringify(get().pipe);
        const pipeChanged = prevPipeJson !== nextPipeJson;
        set((state) => ({
          revision: state.revision + 1,
          previewRevision: pipeChanged ? state.previewRevision + 1 : state.previewRevision,
          dirtySinceLoad: true,
        }));
      },

      redo: () => {
        const temporalState = useEditorStore.temporal.getState();
        if (temporalState.futureStates.length === 0) return;
        const prevPipeJson = JSON.stringify(get().pipe);
        temporalState.redo();
        const nextPipeJson = JSON.stringify(get().pipe);
        const pipeChanged = prevPipeJson !== nextPipeJson;
        set((state) => ({
          revision: state.revision + 1,
          previewRevision: pipeChanged ? state.previewRevision + 1 : state.previewRevision,
          dirtySinceLoad: true,
        }));
      },
    }),
    {
      limit: 50,
      partialize: (state) => ({
        pipe: state.pipe,
        layout: state.layout,
      }),
      equality: (pastState, currentState) =>
        pastState.pipe === currentState.pipe && pastState.layout === currentState.layout,
    },
  ),
);

export const editorStore = useEditorStore;

export function startDraftAutosave(debounceMs = 500): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastRevision = useEditorStore.getState().revision;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const unsubscribe = useEditorStore.subscribe((state) => {
    if (state.revision === lastRevision) return;
    lastRevision = state.revision;
    clearTimer();
    if (!state.dirtySinceLoad && state.published === null) return;

    timer = setTimeout(() => {
      timer = null;
      const latest = useEditorStore.getState();
      if (!latest.dirtySinceLoad && latest.published === null) return;
      saveDraft({
        pipe: latest.pipe,
        layout: latest.layout,
        settings: { livePreview: latest.livePreview },
        ...(latest.published !== null ? { published: latest.published } : {}),
      });
    }, debounceMs);
  });

  return () => {
    clearTimer();
    unsubscribe();
  };
}

/** True when replacing the pipe would discard work: edits since load, or a restored draft. */
export function selectHasWorkToLose(
  s: Pick<EditorState, 'dirtySinceLoad' | 'restoredAt'>,
): boolean {
  return s.dirtySinceLoad || s.restoredAt !== null;
}
