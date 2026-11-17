import { forwardRef } from 'react';
import type { FieldWidgetProps } from './UrlField';

export const KeyValueField = forwardRef<HTMLDivElement, FieldWidgetProps>(function KeyValueField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const entries =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.entries(value as Record<string, string>)
      : [];

  const updateEntries = (next: [string, string][]) => {
    if (next.length === 0) {
      onChange(undefined);
      return;
    }
    const record: Record<string, string> = {};
    for (const [k, v] of next) {
      if (k.trim()) {
        record[k.trim()] = v;
      }
    }
    onChange(record);
  };

  return (
    <div ref={ref} tabIndex={-1} className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-bone">{meta.label}</span>
        <button
          type="button"
          onClick={() => updateEntries([...entries, [`field${entries.length + 1}`, '']])}
          className="text-[11px] px-1.5 py-0.5 rounded bg-raised text-ectoplasm border border-ectoplasm/40"
        >
          + Add path
        </button>
      </div>

      <p id={descId} className="text-[11px] text-mist">
        {meta.description}
      </p>

      {entries.map(([k, v], idx) => (
        <div key={idx} className="flex items-center gap-1">
          <input
            type="text"
            aria-label={`${meta.label} key ${idx + 1}`}
            value={k}
            placeholder="field"
            onChange={(e) => {
              const copy = [...entries];
              copy[idx] = [e.target.value, v];
              updateEntries(copy);
            }}
            className="w-24 rounded bg-raised border border-mist/40 px-1.5 py-1 text-xs text-bone"
          />
          <input
            type="text"
            aria-label={`${meta.label} path ${idx + 1}`}
            value={v}
            placeholder="dotted.path"
            onChange={(e) => {
              const copy = [...entries];
              copy[idx] = [k, e.target.value];
              updateEntries(copy);
            }}
            className="flex-1 rounded bg-raised border border-mist/40 px-1.5 py-1 text-xs text-bone"
          />
          <button
            type="button"
            aria-label={`Remove ${k}`}
            onClick={() => {
              const copy = entries.filter((_, i) => i !== idx);
              updateEntries(copy);
            }}
            className="text-xs px-1.5 py-0.5 text-bloodText"
          >
            ×
          </button>
        </div>
      ))}

      {hint && <p className="text-[11px] text-pumpkin">{hint}</p>}
      {error && (
        <p id={errId} className="text-[11px] text-bloodText">
          {error}
        </p>
      )}
    </div>
  );
});
