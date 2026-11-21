import { useState } from 'react';
import { createEmptyPipe, selectHasWorkToLose, useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import { autoLayout } from '../editor/layout';
import { ExamplePicker } from './ExamplePicker';
import { FileMenu } from './FileMenu';
import { PublishMenu } from './PublishMenu';
import { RunButton } from './RunButton';
import { ConfirmDialog } from './ConfirmDialog';

export interface TopBarProps {
  readonly skipInitialExample?: boolean;
  readonly narrowScreen?: boolean;
  readonly children?: React.ReactNode;
}

export function TopBar({
  skipInitialExample = false,
  narrowScreen = false,
  children,
}: TopBarProps) {
  const pipeName = useEditorStore((s) => s.pipe.name);
  const livePreview = useEditorStore((s) => s.livePreview);
  const hasWorkToLose = useEditorStore(selectHasWorkToLose);
  const restoredAt = useEditorStore((s) => s.restoredAt);
  const setPipeName = useEditorStore((s) => s.setPipeName);
  const setLivePreview = useEditorStore((s) => s.setLivePreview);
  const replaceDocument = useEditorStore((s) => s.replaceDocument);
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);

  const performNew = () => {
    const empty = createEmptyPipe();
    useRunStore.getState().reset();
    replaceDocument({ pipe: empty, layout: autoLayout(empty) }, { origin: 'new' });
  };

  return (
    <header
      role="banner"
      className="bg-surface border-b border-raised px-4 py-2 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3">
        <h1 className="font-display text-lg font-bold text-bone">Phantom Pipes</h1>
        {!narrowScreen ? (
          <input
            type="text"
            aria-label="Pipe name"
            maxLength={80}
            value={pipeName}
            onChange={(e) => setPipeName(e.target.value)}
            className="bg-raised text-bone border border-mist/40 rounded px-2 py-1 text-xs font-semibold w-48"
          />
        ) : (
          <span className="text-xs font-semibold text-bone">{pipeName}</span>
        )}
        {restoredAt && (
          <span data-testid="restored-draft-notice" className="text-xs text-mist">
            Restored draft from {restoredAt}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <ExamplePicker skipInitialLoad={skipInitialExample} />

        {!narrowScreen && (
          <>
            <button
              type="button"
              onClick={() => {
                if (hasWorkToLose) {
                  setConfirmNewOpen(true);
                } else {
                  performNew();
                }
              }}
              className="px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone"
            >
              New
            </button>

            <FileMenu />

            <PublishMenu />

            {children}

            <label className="flex items-center gap-1.5 text-xs text-mist cursor-pointer select-none px-1">
              <input
                type="checkbox"
                aria-label="Live preview"
                checked={livePreview}
                onChange={(e) => setLivePreview(e.target.checked)}
                className="accent-ectoplasm"
              />
              <span>Live preview</span>
            </label>
          </>
        )}

        <RunButton />
      </div>

      <ConfirmDialog
        open={confirmNewOpen}
        title="Start a new pipe?"
        message="Starting a new pipe will replace your unsaved changes on the canvas."
        confirmLabel="Start new"
        onCancel={() => setConfirmNewOpen(false)}
        onConfirm={() => {
          setConfirmNewOpen(false);
          performNew();
        }}
      />
    </header>
  );
}
