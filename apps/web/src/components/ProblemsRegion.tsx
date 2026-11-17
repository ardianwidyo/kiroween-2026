import { useMemo } from 'react';
import { useEditorStore } from '../editor/store';
import { runLocalChecks, type EditorProblem } from '../pipe/checks';
import { useRunStore } from '../run/store';

export function ProblemsRegion() {
  const pipe = useEditorStore((s) => s.pipe);
  const select = useEditorStore((s) => s.select);
  const serviceIssues = useRunStore((s) => s.serviceIssues);

  const problems = useMemo<EditorProblem[]>(() => {
    const local = runLocalChecks(pipe);
    const service: EditorProblem[] = serviceIssues.map((iss) => ({
      source: 'service',
      code: iss.code,
      message: iss.message,
      ...(iss.nodeId !== undefined ? { nodeId: iss.nodeId } : {}),
      ...(iss.edge !== undefined ? { edge: iss.edge } : {}),
      ...(iss.path !== undefined ? { path: iss.path } : {}),
    }));
    return [...local, ...service];
  }, [pipe, serviceIssues]);

  if (problems.length === 0) {
    return <section aria-label="Problems" className="sr-only" />;
  }

  return (
    <section
      aria-label="Problems"
      className="bg-surface border-t border-raised px-4 py-2 max-h-32 overflow-y-auto space-y-1"
    >
      <h2 className="text-xs font-semibold text-bloodText">Problems ({problems.length})</h2>
      <ul className="space-y-1">
        {problems.map((prob, idx) => {
          const targetNodeId = prob.nodeId ?? prob.edge?.from;
          return (
            <li key={idx}>
              <button
                type="button"
                onClick={() => {
                  if (targetNodeId) {
                    select({ kind: 'node', id: targetNodeId });
                  }
                }}
                className="w-full text-left text-xs text-bloodText hover:underline bg-raised/60 rounded px-2 py-1 flex items-center justify-between gap-2"
              >
                <span>{prob.message}</span>
                {targetNodeId && (
                  <span className="text-[11px] text-mist shrink-0">[{targetNodeId}]</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
