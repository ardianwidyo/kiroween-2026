import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Announcer } from './components/Announcer';
import { PipeCanvas } from './components/canvas/PipeCanvas';
import { OutputRegion } from './components/OutputRegion';
import { Palette } from './components/Palette';
import { SidePanel } from './components/panel/SidePanel';
import { ProblemsRegion } from './components/ProblemsRegion';
import { ServiceBanner } from './components/ServiceBanner';
import { TopBar } from './components/TopBar';
import { isStorageAvailable, loadDraft } from './editor/draft';
import { startDraftAutosave, useEditorStore } from './editor/store';
import { startCatalogMarkSync } from './medium/store';
import { readCopyId, useCopyFromLink } from './share/useCopyFromLink';
import { ConfirmDialog } from './components/ConfirmDialog';
import { SeanceBox } from './components/SeanceBox';
import { startScheduler } from './run/scheduler';
import { useNarrowScreen } from './theme/useNarrowScreen';

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: Infinity,
            retry: false,
          },
        },
      }),
  );

  // A `?copy=` link: read once, so that the example picker does not replace the copy.
  const [copyId] = useState(readCopyId);
  const copy = useCopyFromLink(copyId);

  const [skipInitialExample] = useState(() => {
    const store = useEditorStore.getState();
    if (!isStorageAvailable()) {
      store.setStorageWarning(true);
      return copyId !== null;
    }
    store.setStorageWarning(false);
    const res = loadDraft();
    if (res.ok) {
      store.replaceDocument(
        { pipe: res.value.pipe, layout: res.value.layout },
        {
          origin: 'draft',
          livePreview: res.value.settings.livePreview,
          restoredAt: res.value.savedAt,
          published: res.value.published ?? null,
        },
      );
      return true;
    }
    if (!res.empty) {
      store.setToast(res.error);
    }
    return copyId !== null;
  });

  const storageWarning = useEditorStore((s) => s.storageWarning);
  const narrowScreen = useNarrowScreen();

  useEffect(() => {
    const disposeScheduler = startScheduler();
    const disposeAutosave = startDraftAutosave(500);
    const disposeCatalogMarks = startCatalogMarkSync();
    return () => {
      disposeScheduler();
      disposeAutosave();
      disposeCatalogMarks();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-crypt text-bone flex flex-col font-sans">
        <TopBar skipInitialExample={skipInitialExample} narrowScreen={narrowScreen} />
        {storageWarning && (
          <div
            role="status"
            data-testid="storage-warning"
            className="bg-raised border-b border-pumpkin px-4 py-1.5 text-xs text-pumpkinText"
          >
            Your changes won&apos;t survive a reload in this browser
          </div>
        )}
        <ServiceBanner />
        {!narrowScreen && <SeanceBox />}
        <div className="flex-1 flex overflow-hidden">
          {!narrowScreen && <Palette />}
          <main className="flex-1 flex flex-col overflow-hidden">
            <PipeCanvas viewOnly={narrowScreen} />
            <ProblemsRegion />
            <OutputRegion mobileSheet={narrowScreen} />
          </main>
          {!narrowScreen && <SidePanel />}
        </div>
        <Announcer />
        <ConfirmDialog
          open={copy.pending !== null}
          title="Replace current pipe?"
          message="Opening a copy will replace your unsaved changes on the canvas. Undo brings them back."
          confirmLabel="Open the copy"
          onCancel={copy.cancel}
          onConfirm={copy.confirm}
        />
      </div>
    </QueryClientProvider>
  );
}
