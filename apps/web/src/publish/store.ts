import { create } from 'zustand';
import type { PublishServiceError } from './client';
import type { PublishLinks, PublishResponse } from './guards';

export type PublishState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'publishing'; readonly publishId: number }
  | { readonly phase: 'published'; readonly result: PublishResponse; readonly keyKept: boolean }
  | { readonly phase: 'updating'; readonly publishId: number }
  | { readonly phase: 'unpublishing'; readonly publishId: number }
  /** A published pipe whose links are known (read from the service, or kept after an update). */
  | { readonly phase: 'managing'; readonly links: PublishLinks; readonly updated: boolean }
  | { readonly phase: 'failed'; readonly error: PublishServiceError };

export type PublishEvent =
  | { readonly type: 'submit'; readonly publishId: number }
  | {
      readonly type: 'done';
      readonly publishId: number;
      readonly result: PublishResponse;
      readonly keyKept: boolean;
    }
  | { readonly type: 'update'; readonly publishId: number }
  | { readonly type: 'updated'; readonly publishId: number; readonly links: PublishLinks }
  | { readonly type: 'unpublish'; readonly publishId: number }
  | { readonly type: 'unpublished'; readonly publishId: number }
  | { readonly type: 'links'; readonly links: PublishLinks }
  | { readonly type: 'failed'; readonly publishId: number; readonly error: PublishServiceError }
  | { readonly type: 'reset' };

export const initialState: PublishState = { phase: 'idle' };

type Busy = Extract<PublishState, { readonly phase: 'publishing' | 'updating' | 'unpublishing' }>;

function isBusy(state: PublishState): state is Busy {
  return (
    state.phase === 'publishing' || state.phase === 'updating' || state.phase === 'unpublishing'
  );
}

/** Pure transitions. A result for a request that is no longer current changes nothing. */
export function reduce(state: PublishState, event: PublishEvent): PublishState {
  switch (event.type) {
    case 'submit':
      return isBusy(state) ? state : { phase: 'publishing', publishId: event.publishId };
    case 'update':
      return isBusy(state) ? state : { phase: 'updating', publishId: event.publishId };
    case 'unpublish':
      return isBusy(state) ? state : { phase: 'unpublishing', publishId: event.publishId };
    case 'done':
      if (state.phase !== 'publishing' || state.publishId !== event.publishId) return state;
      return { phase: 'published', result: event.result, keyKept: event.keyKept };
    case 'updated':
      if (state.phase !== 'updating' || state.publishId !== event.publishId) return state;
      return { phase: 'managing', links: event.links, updated: true };
    case 'unpublished':
      if (state.phase !== 'unpublishing' || state.publishId !== event.publishId) return state;
      return initialState;
    case 'links':
      return state.phase === 'idle'
        ? { phase: 'managing', links: event.links, updated: false }
        : state;
    case 'failed':
      if (!isBusy(state) || state.publishId !== event.publishId) return state;
      return { phase: 'failed', error: event.error };
    case 'reset':
      return isBusy(state) ? state : initialState;
  }
}

export interface PublishUiState {
  readonly machine: PublishState;
  readonly announcement: string;
  dispatch: (event: PublishEvent) => void;
  announce: (text: string) => void;
}

export const usePublishStore = create<PublishUiState>()((set) => ({
  machine: initialState,
  announcement: '',
  dispatch: (event) => {
    set((state) => {
      const machine = reduce(state.machine, event);
      return machine === state.machine ? state : { machine };
    });
  },
  announce: (announcement) => {
    set({ announcement });
  },
}));
