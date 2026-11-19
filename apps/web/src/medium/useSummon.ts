import { selectHasWorkToLose, useEditorStore } from '../editor/store';
import { runLocalChecks } from '../pipe/checks';
import { validatePipe } from '../pipe/schema';
import { runOnce } from '../run/runner';
import { useRunStore } from '../run/store';
import { summon, type MediumServiceError } from './client';
import type { SummonedPipe } from './guards';
import { useMediumStore } from './store';

let controller: AbortController | null = null;
let lastSummonId = 0;

const CURSED = 'The spirits sent something cursed beyond repair. Try again.';

function announceOutcome(result: SummonedPipe): string {
  const nodes = result.pipe.nodes.length;
  const saved = result.savedAnswer ? ' Saved answer.' : '';
  return `Summoned '${result.name}' with ${nodes} nodes.${saved}`;
}

/** The pipe has passed the service's checks; check it again here before it reaches the canvas. */
function isSafeToPlace(result: SummonedPipe): boolean {
  return validatePipe(result.pipe).length === 0 && runLocalChecks(result.pipe).length === 0;
}

function place(result: SummonedPipe): void {
  const medium = useMediumStore.getState();
  if (!isSafeToPlace(result)) {
    console.error('The medium sent a pipe that failed the local checks.');
    useEditorStore.getState().setToast(CURSED);
    medium.dispatch({ type: 'reset' });
    return;
  }
  useRunStore.getState().reset();
  useEditorStore.getState().summonDocument({ pipe: result.pipe });

  const editor = useEditorStore.getState();
  const nodes = new Map<string, string>();
  for (const source of result.sources) {
    const node = editor.pipe.nodes.find((candidate) => candidate.id === source.nodeId);
    const url = (node?.config as { url?: unknown } | undefined)?.url;
    if (source.origin === 'catalog' && typeof url === 'string') nodes.set(source.nodeId, url);
  }
  medium.setCatalogMarks(nodes.size > 0 ? { token: editor.materializeToken, nodes } : null);
  medium.announce(announceOutcome(result));

  // With live preview on, the scheduler runs the new pipe; otherwise run it once here.
  if (!editor.livePreview) void runOnce();
}

function failWith(summonId: number, error: MediumServiceError): void {
  const medium = useMediumStore.getState();
  if (error.kind === 'aborted') return;
  medium.dispatch({ type: 'failed', summonId, error });
  medium.announce(error.message);
}

function isCurrent(summonId: number): boolean {
  const { machine } = useMediumStore.getState();
  return machine.phase === 'summoning' && machine.summonId === summonId;
}

export function submitSummon(request: string, exampleId: string | null): void {
  const medium = useMediumStore.getState();
  const { phase } = medium.machine;
  if (phase === 'summoning' || phase === 'confirming') return;

  const summonId = ++lastSummonId;
  const own = new AbortController();
  controller = own;
  medium.dispatch({ type: 'submit', summonId, request, exampleId });
  medium.announce('Summoning a pipe…');

  void summon({ request, exampleId }, own.signal).then((res) => {
    if (!isCurrent(summonId)) return;
    const store = useMediumStore.getState();
    if (!res.ok) {
      failWith(summonId, res.error);
      return;
    }
    const outcome = res.value;
    if (outcome.outcome === 'declined') {
      store.dispatch({ type: 'declined', summonId, reason: outcome.reason });
      store.announce(outcome.reason);
    } else if (outcome.outcome === 'failed') {
      const error = { kind: 'checks_failed', message: outcome.message } as const;
      store.dispatch({ type: 'failed', summonId, error });
      store.announce(outcome.message);
    } else {
      const hasWorkToLose = selectHasWorkToLose(useEditorStore.getState());
      store.dispatch({ type: 'pipe', summonId, result: outcome, hasWorkToLose });
      const next = useMediumStore.getState().machine;
      if (next.phase === 'placed') place(next.result);
    }
  });
}

export function cancelSummon(): void {
  const medium = useMediumStore.getState();
  if (medium.machine.phase !== 'summoning') return;
  controller?.abort();
  medium.dispatch({ type: 'cancel' });
  medium.announce('Séance cancelled.');
}

export function confirmPlacement(): void {
  const medium = useMediumStore.getState();
  medium.dispatch({ type: 'confirm' });
  const next = useMediumStore.getState().machine;
  if (next.phase === 'placed') place(next.result);
}

export function declinePlacement(): void {
  useMediumStore.getState().dispatch({ type: 'decline' });
}

export function resetSummon(): void {
  useMediumStore.getState().dispatch({ type: 'reset' });
}

export function useSummon() {
  const machine = useMediumStore((s) => s.machine);
  return { machine, submitSummon, cancelSummon, confirmPlacement, declinePlacement, resetSummon };
}
