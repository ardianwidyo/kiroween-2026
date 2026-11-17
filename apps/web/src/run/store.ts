import { create } from 'zustand';
import type { RunResult, ValidationIssue } from './guards';
import type { ServiceError } from './client';
import { useEditorStore } from '../editor/store';

export type RunPhase = 'idle' | 'waiting' | 'running' | 'done' | 'rejected' | 'failed' | 'cooldown';

export interface RunState {
  readonly phase: RunPhase;
  readonly result: RunResult | null;
  readonly resultRevision: number | null;
  readonly serviceError: ServiceError | null;
  readonly serviceIssues: readonly ValidationIssue[];
  readonly serviceIssuesRevision: number | null;
  readonly inFlightRevision: number | null;

  setWaiting: () => void;
  setRunning: (revision: number) => void;
  setDone: (result: RunResult, revision: number) => void;
  setRejected: (issues: readonly ValidationIssue[], revision: number) => void;
  setFailed: (error: ServiceError) => void;
  setCooldown: (error: ServiceError) => void;
  setIdle: () => void;
  dismissServiceError: () => void;
  reset: () => void;
}

export const useRunStore = create<RunState>()((set) => ({
  phase: 'idle',
  result: null,
  resultRevision: null,
  serviceError: null,
  serviceIssues: [],
  serviceIssuesRevision: null,
  inFlightRevision: null,

  setWaiting: () => {
    set({ phase: 'waiting' });
  },

  setRunning: (revision) => {
    set((state) => ({
      phase: 'running',
      inFlightRevision: revision,
      serviceError: null,
      serviceIssues: state.serviceIssuesRevision === revision ? state.serviceIssues : [],
    }));
  },

  setDone: (result, revision) => {
    set({
      phase: 'done',
      result,
      resultRevision: revision,
      serviceError: null,
      serviceIssues: [],
      serviceIssuesRevision: null,
      inFlightRevision: null,
    });
  },

  setRejected: (issues, revision) => {
    set({
      phase: 'rejected',
      serviceIssues: issues,
      serviceIssuesRevision: revision,
      serviceError: null,
      inFlightRevision: null,
    });
  },

  setFailed: (error) => {
    set({
      phase: 'failed',
      serviceError: error,
      inFlightRevision: null,
    });
  },

  setCooldown: (error) => {
    set({
      phase: 'cooldown',
      serviceError: error,
      inFlightRevision: null,
    });
  },

  setIdle: () => {
    set({
      phase: 'idle',
      inFlightRevision: null,
    });
  },

  dismissServiceError: () => {
    set({ serviceError: null });
  },

  reset: () => {
    set({
      phase: 'idle',
      result: null,
      resultRevision: null,
      serviceError: null,
      serviceIssues: [],
      serviceIssuesRevision: null,
      inFlightRevision: null,
    });
  },
}));

export const runStore = useRunStore;

export function selectIsStale(
  runState: Pick<RunState, 'resultRevision'>,
  previewRevision: number = useEditorStore.getState().previewRevision,
): boolean {
  return runState.resultRevision !== previewRevision;
}
