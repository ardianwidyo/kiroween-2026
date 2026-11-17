import { useRef, useState } from 'react';
import { MAX_FILE_BYTES, parse, serialize, type EditorFileEnvelope } from '../editor/draft';
import { selectHasWorkToLose, useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import { ConfirmDialog } from './ConfirmDialog';

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsText(file);
  });
}

export function FileMenu() {
  const pipe = useEditorStore((s) => s.pipe);
  const layout = useEditorStore((s) => s.layout);
  const livePreview = useEditorStore((s) => s.livePreview);
  const hasWorkToLose = useEditorStore(selectHasWorkToLose);
  const replaceDocument = useEditorStore((s) => s.replaceDocument);
  const setToast = useEditorStore((s) => s.setToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<EditorFileEnvelope | null>(null);

  const handleExport = () => {
    const content = serialize({
      pipe,
      layout,
      settings: { livePreview },
    });
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pipe.id}.pipe.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const applyImport = (env: EditorFileEnvelope) => {
    useRunStore.getState().reset();
    replaceDocument(
      { pipe: env.pipe, layout: env.layout },
      { origin: 'import', livePreview: env.settings.livePreview },
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setToast('Not a pipe file: file exceeds the 256 KB limit');
      return;
    }

    const text = await readFileText(file);
    const res = parse(text);
    if (!res.ok) {
      setToast(res.error);
      return;
    }

    if (hasWorkToLose) {
      setPendingImport(res.value);
    } else {
      applyImport(res.value);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone"
      >
        Import
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Import pipe file"
        onChange={(e) => {
          void handleFileChange(e);
        }}
        className="sr-only"
      />

      <button
        type="button"
        onClick={handleExport}
        className="px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone"
      >
        Export
      </button>

      <ConfirmDialog
        open={pendingImport !== null}
        title="Replace current pipe?"
        message="Importing a file will replace your unsaved changes on the canvas."
        confirmLabel="Import"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          const env = pendingImport;
          setPendingImport(null);
          if (env) {
            applyImport(env);
          }
        }}
      />
    </div>
  );
}
