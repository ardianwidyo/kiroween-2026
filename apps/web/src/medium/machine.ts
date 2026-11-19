import type { MediumServiceError } from './client';
import type { SummonedPipe } from './guards';

export interface ChecksFailedError {
  readonly kind: 'checks_failed';
  readonly message: string;
}

export type SummonFailure = MediumServiceError | ChecksFailedError;

export type SummonState =
  | { readonly phase: 'idle' }
  | {
      readonly phase: 'summoning';
      readonly summonId: number;
      readonly request: string;
      readonly exampleId: string | null;
    }
  | { readonly phase: 'confirming'; readonly summonId: number; readonly result: SummonedPipe }
  | { readonly phase: 'placed'; readonly result: SummonedPipe }
  | { readonly phase: 'declined'; readonly reason: string }
  | { readonly phase: 'failed'; readonly error: SummonFailure };

export type SummonEvent =
  | {
      readonly type: 'submit';
      readonly summonId: number;
      readonly request: string;
      readonly exampleId: string | null;
    }
  | { readonly type: 'cancel' }
  | {
      readonly type: 'pipe';
      readonly summonId: number;
      readonly result: SummonedPipe;
      readonly hasWorkToLose: boolean;
    }
  | { readonly type: 'declined'; readonly summonId: number; readonly reason: string }
  | { readonly type: 'failed'; readonly summonId: number; readonly error: SummonFailure }
  | { readonly type: 'confirm' }
  | { readonly type: 'decline' }
  | { readonly type: 'reset' };

export const initialState: SummonState = { phase: 'idle' };

/** Pure transitions. A result for a summon that is no longer current changes nothing. */
export function reduce(state: SummonState, event: SummonEvent): SummonState {
  switch (event.type) {
    case 'submit':
      if (state.phase === 'summoning' || state.phase === 'confirming') return state;
      return {
        phase: 'summoning',
        summonId: event.summonId,
        request: event.request,
        exampleId: event.exampleId,
      };
    case 'cancel':
      return state.phase === 'summoning' ? initialState : state;
    case 'pipe':
      if (state.phase !== 'summoning' || state.summonId !== event.summonId) return state;
      return event.hasWorkToLose
        ? { phase: 'confirming', summonId: event.summonId, result: event.result }
        : { phase: 'placed', result: event.result };
    case 'declined':
      if (state.phase !== 'summoning' || state.summonId !== event.summonId) return state;
      return { phase: 'declined', reason: event.reason };
    case 'failed':
      if (state.phase !== 'summoning' || state.summonId !== event.summonId) return state;
      return { phase: 'failed', error: event.error };
    case 'confirm':
      return state.phase === 'confirming' ? { phase: 'placed', result: state.result } : state;
    case 'decline':
      return state.phase === 'confirming' ? initialState : state;
    case 'reset':
      return state.phase === 'summoning' || state.phase === 'confirming' ? state : initialState;
  }
}
