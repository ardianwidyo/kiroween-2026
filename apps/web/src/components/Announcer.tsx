import { useRunStore } from '../run/store';

export function Announcer() {
  const phase = useRunStore((s) => s.phase);
  const result = useRunStore((s) => s.result);
  const serviceError = useRunStore((s) => s.serviceError);

  let announcement = '';
  if (phase === 'running') {
    announcement = 'Running pipe';
  } else if (phase === 'done' && result) {
    const cursedCount = Object.values(result.nodes).filter((r) => r.status === 'error').length;
    if (cursedCount > 0) {
      announcement = `Pipe finished: ${result.output.length} items (${cursedCount} nodes cursed)`;
    } else {
      announcement = `Pipe finished: ${result.output.length} items`;
    }
  } else if (phase === 'rejected') {
    announcement = 'Pipe rejected: check Problems';
  } else if (phase === 'cooldown') {
    announcement = serviceError?.message ?? 'Too many summonings';
  } else if (phase === 'failed') {
    announcement = serviceError?.message ?? 'Pipe run failed';
  }

  return (
    <div role="status" aria-live="polite" data-testid="status-announcer" className="sr-only">
      {announcement}
    </div>
  );
}
