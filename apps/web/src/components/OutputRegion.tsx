import { useState } from 'react';
import { safeUrl } from '../lib/safeUrl';
import { stripTags, truncate } from '../lib/text';
import type { PipeItem } from '../run/guards';
import { selectIsStale, useRunStore } from '../run/store';
import { useEditorStore } from '../editor/store';
import { ItemDialog } from './ItemDialog';

export interface OutputRegionProps {
  readonly mobileSheet?: boolean;
}

export function OutputRegion({ mobileSheet = false }: OutputRegionProps) {
  const result = useRunStore((s) => s.result);
  const resultRevision = useRunStore((s) => s.resultRevision);
  const previewRevision = useEditorStore((s) => s.previewRevision);
  const stale = selectIsStale({ resultRevision }, previewRevision);
  const [selectedItem, setSelectedItem] = useState<PipeItem | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const items = result?.output ?? [];

  return (
    <section
      aria-label="Output"
      data-testid="output-region"
      className={`bg-surface border-t border-raised px-4 py-3 ${
        mobileSheet
          ? 'fixed bottom-0 inset-x-0 z-30 max-h-[60vh] overflow-y-auto rounded-t-lg shadow-ectoplasm'
          : 'max-h-56 overflow-y-auto'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-bold text-bone">Output</h2>
          <span className="text-xs text-mist">
            {result ? `${items.length} items` : 'Not run yet'}
          </span>
          {result && stale && <span className="text-xs text-pumpkin">Out of date</span>}
        </div>
        {mobileSheet && (
          <button
            type="button"
            onClick={() => setSheetExpanded((v) => !v)}
            className="text-xs text-ectoplasm px-2 py-0.5 rounded bg-raised"
          >
            {sheetExpanded ? 'Collapse' : 'Expand'}
          </button>
        )}
      </div>

      {(!mobileSheet || sheetExpanded || items.length > 0) && (
        <ul className={`space-y-2 ${stale ? 'opacity-60' : ''}`} aria-label="Output items">
          {items.map((item, idx) => {
            const title = truncate(stripTags(item.title ?? `(Item ${idx + 1})`));
            const summary = item.summary ? truncate(stripTags(item.summary)) : '';
            const published = item.published ? stripTags(item.published) : '';
            const href = safeUrl(item.link);
            const extraEntries = item.extra ? Object.entries(item.extra).slice(0, 20) : [];

            return (
              <li
                key={idx}
                data-testid="output-item"
                className="bg-raised rounded px-3 py-2 text-xs space-y-1 border border-mist/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-bone truncate">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="text-ectoplasm hover:underline"
                      >
                        {title}
                      </a>
                    ) : (
                      <span>{title}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {published && <span className="text-mist">{published}</span>}
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="text-[11px] text-mist hover:text-bone underline"
                    >
                      Open item
                    </button>
                  </div>
                </div>

                {summary && <p className="text-mist break-words">{summary}</p>}

                {extraEntries.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {extraEntries.map(([k, v]) => (
                      <span key={k} className="px-1.5 py-0.5 rounded bg-surface text-mist">
                        {stripTags(k)}:{' '}
                        {truncate(stripTags(typeof v === 'string' ? v : JSON.stringify(v)), 60)}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ItemDialog item={selectedItem} onClose={() => setSelectedItem(null)} />
    </section>
  );
}
