import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getPipe, listPipes } from '../run/client';
import { validatePipe, type Pipe } from '../pipe/schema';
import { selectHasWorkToLose, useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import { ConfirmDialog } from './ConfirmDialog';

export interface ExamplePickerProps {
  readonly skipInitialLoad?: boolean;
}

export function ExamplePicker({ skipInitialLoad = false }: ExamplePickerProps) {
  const queryClient = useQueryClient();
  const hasWorkToLose = useEditorStore(selectHasWorkToLose);
  const currentPipeId = useEditorStore((s) => s.pipe.id);
  const replaceDocument = useEditorStore((s) => s.replaceDocument);
  const setToast = useEditorStore((s) => s.setToast);
  const didInitialLoad = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const { data: summaries } = useQuery({
    queryKey: ['pipes'],
    queryFn: async () => {
      const res = await listPipes();
      if (!res.ok) {
        useRunStore.getState().setFailed(res.error);
        return [];
      }
      return [...res.value].sort((a, b) => a.name.localeCompare(b.name));
    },
    staleTime: Infinity,
  });

  const loadExampleById = useCallback(
    async (id: string, options?: { readonly preserveToast?: boolean }) => {
      const res = await getPipe(id);
      if (!res.ok) {
        if (res.error.kind === 'not_found') {
          void queryClient.invalidateQueries({ queryKey: ['pipes'] });
        }
        useRunStore.getState().setFailed(res.error);
        setToast(res.error.message);
        return;
      }

      const ajvErrors = validatePipe(res.value);
      if (ajvErrors.length > 0) {
        setToast('This example is cursed beyond repair');
        return;
      }

      useRunStore.getState().reset();
      replaceDocument(
        { pipe: res.value as Pipe, layout: {} },
        {
          origin: 'example',
          ...(options?.preserveToast !== undefined ? { preserveToast: options.preserveToast } : {}),
        },
      );
    },
    [queryClient, replaceDocument, setToast],
  );

  useEffect(() => {
    if (skipInitialLoad || didInitialLoad.current) return;
    if (!summaries || summaries.length === 0) return;
    didInitialLoad.current = true;
    const first = summaries[0];
    if (first) {
      void loadExampleById(first.id, { preserveToast: true });
    }
  }, [skipInitialLoad, summaries, loadExampleById]);

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    if (!id) return;
    if (hasWorkToLose) {
      setPendingId(id);
    } else {
      void loadExampleById(id);
    }
  };

  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-mist">
        <span>Example:</span>
        <select
          aria-label="Example pipe"
          value={summaries?.some((s) => s.id === currentPipeId) ? currentPipeId : ''}
          onChange={handleSelectChange}
          className="bg-raised text-bone border border-mist/40 rounded px-2 py-1 text-xs"
        >
          {(!summaries || !summaries.some((s) => s.id === currentPipeId)) && (
            <option value="">Custom / Select…</option>
          )}
          {(summaries ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>

      <ConfirmDialog
        open={pendingId !== null}
        title="Replace current pipe?"
        message="Opening an example will replace your unsaved changes on the canvas."
        confirmLabel="Replace"
        onCancel={() => setPendingId(null)}
        onConfirm={() => {
          const id = pendingId;
          setPendingId(null);
          if (id) {
            void loadExampleById(id);
          }
        }}
      />
    </>
  );
}
