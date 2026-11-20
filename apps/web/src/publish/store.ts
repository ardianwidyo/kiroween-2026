import { create } from 'zustand';
import type { PublishServiceError } from './client';
import type { PublishResponse } from './guards';

export type PublishState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'publishing'; readonly publishId: number }
  | { readonly phase: 'published'; readonly result: PublishResponse; readonly keyKept: boolean }
  | { readonly phase: 'failed'; readonly error: PublishServiceError };

export type PublishEvent =
  | { readonly type: 'submit'; readonly publishId: number }
  | {
      readonly type: 'done';
      readonly publishId: number;
      readonly result: PublishResponse;
      readonly keyKept: boolean;
    }
  | { readonly type: 'failed'; readonly publishId: number; readonly error: PublishServiceError }
  | { readonly type: 'reset' };

export const initialState: PublishState = { phase: 'idle' };

/** Pure transitions. A result for a request that is no longer current changes nothing. */
export function reduce(state: PublishState, event: PublishEvent): PublishState {
  switch (event.type) {
    case 'submit':
      return state.phase === 'publishing'
        ? state
        : { phase: 'publishing', publishId: event.publishId };
    case 'done':
      if (state.phase !== 'publishing' || state.publishId !== event.publishId) return state;
      return { phase: 'published', result: event.result, keyKept: event.keyKept };
    case 'failed':
      if (state.phase !== 'publishing' || state.publishId !== event.publishId) return state;
      return { phase: 'failed', error: event.error };
    case 'reset':
      return state.phase === 'publishing' ? state : initialState;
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
