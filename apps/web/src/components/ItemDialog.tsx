import { useEffect } from 'react';
import { safeUrl } from '../lib/safeUrl';
import { stripTags } from '../lib/text';
import type { PipeItem } from '../run/guards';

export interface ItemDialogProps {
  readonly item: PipeItem | null;
  readonly onClose: () => void;
}

export function ItemDialog({ item, onClose }: ItemDialogProps) {
  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [item, onClose]);

  if (!item) return null;

  const title = stripTags(item.title ?? '(Untitled)');
  const summary = item.summary ? stripTags(item.summary) : '';
  const published = item.published ? stripTags(item.published) : '';
  const validHref = safeUrl(item.link);
  const extraEntries = item.extra ? Object.entries(item.extra).slice(0, 20) : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-crypt/80 p-4"
    >
      <div className="bg-surface border border-raised rounded-md max-w-lg w-full p-4 space-y-3 text-bone shadow-ectoplasm">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-display text-base font-bold text-bone break-words">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-xs rounded bg-raised text-mist hover:text-bone"
          >
            Close
          </button>
        </div>

        {published && <div className="text-xs text-mist">{published}</div>}

        {item.link && (
          <div className="text-xs break-all">
            {validHref ? (
              <a
                href={validHref}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-ectoplasm underline"
              >
                {validHref}
              </a>
            ) : (
              <span className="text-mist">{stripTags(item.link)}</span>
            )}
          </div>
        )}

        {summary && <p className="text-sm text-bone whitespace-pre-wrap break-words">{summary}</p>}

        {extraEntries.length > 0 && (
          <dl className="border-t border-raised pt-2 space-y-1 text-xs">
            {extraEntries.map(([key, val]) => (
              <div key={key} className="flex gap-2">
                <dt className="text-mist font-semibold">{stripTags(key)}:</dt>
                <dd className="text-bone break-all">
                  {stripTags(typeof val === 'string' ? val : JSON.stringify(val))}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
