import { safeUrl } from '../../lib/safeUrl';
import { stripTags, truncate } from '../../lib/text';
import type { PipeItem } from '../../run/guards';

export interface PreviewListProps {
  readonly items: readonly PipeItem[];
  readonly stale: boolean;
}

export function PreviewList({ items, stale }: PreviewListProps) {
  const capped = items.slice(0, 5);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-mist uppercase tracking-wider">
          Preview ({capped.length})
        </h3>
        {stale && <span className="text-xs text-pumpkin">Out of date</span>}
      </div>

      {capped.length === 0 ? (
        <p className="text-xs text-mist">No preview items yet.</p>
      ) : (
        <ul className={`space-y-1.5 ${stale ? 'opacity-60' : ''}`}>
          {capped.map((item, idx) => {
            const title = truncate(stripTags(item.title ?? `(Item ${idx + 1})`));
            const summary = item.summary ? truncate(stripTags(item.summary)) : '';
            const href = safeUrl(item.link);
            const extraEntries = item.extra ? Object.entries(item.extra).slice(0, 20) : [];

            return (
              <li
                key={idx}
                data-testid="preview-item"
                className="bg-raised rounded p-2 text-xs space-y-1 border border-mist/20"
              >
                <div className="font-semibold text-bone break-words">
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
                {summary && <p className="text-mist break-words">{summary}</p>}
                {extraEntries.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {extraEntries.map(([k, v]) => (
                      <span
                        key={k}
                        className="px-1 py-0.5 rounded bg-surface text-[11px] text-mist"
                      >
                        {stripTags(k)}:{' '}
                        {truncate(stripTags(typeof v === 'string' ? v : JSON.stringify(v)), 40)}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
