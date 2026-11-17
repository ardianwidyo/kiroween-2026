import { useEffect } from 'react';
import { useEditorStore } from '../editor/store';
import { selectIsStale, useRunStore } from '../run/store';
import { runOnce } from '../run/runner';

export function RunButton() {
  const pipe = useEditorStore((s) => s.pipe);
  const previewRevision = useEditorStore((s) => s.previewRevision);
  const phase = useRunStore((s) => s.phase);
  const result = useRunStore((s) => s.result);
  const resultRevision = useRunStore((s) => s.resultRevision);

  const isEmpty = !pipe.nodes.some((n) => n.type.startsWith('source.'));
  const isRunning = phase === 'running';
  const isCooldown = phase === 'cooldown';
  const isStale = selectIsStale({ resultRevision }, previewRevision);
  const showCandle = !isEmpty && (result === null || isStale);

  const disabled = isEmpty || isCooldown;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!disabled) {
          void runOnce();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [disabled]);

  return (
    <button
      type="button"
      disabled={disabled}
      aria-description={showCandle ? 'Changes not yet previewed' : undefined}
      onClick={() => {
        if (!disabled) {
          void runOnce();
        }
      }}
      className="px-3 py-1 rounded text-xs font-semibold bg-raised border border-ectoplasm text-ectoplasm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
    >
      {showCandle && (
        <span data-testid="run-candle" aria-hidden="true" className="candle inline-block">
          🕯️
        </span>
      )}
      <span>{isRunning ? 'Summoning…' : 'Run'}</span>
    </button>
  );
}
