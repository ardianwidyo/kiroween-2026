import { forwardRef } from 'react';
import type { FieldWidgetProps } from './UrlField';

const STANDARD_FIELDS = ['title', 'link', 'published', 'summary'] as const;

export const FieldMapField = forwardRef<HTMLDivElement, FieldWidgetProps>(function FieldMapField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const mapObj =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, string>)
      : {};

  const handleFieldChange = (key: string, nextVal: string) => {
    const next: Record<string, string> = { ...mapObj };
    if (nextVal.trim() === '') {
      delete next[key];
    } else {
      next[key] = nextVal;
    }
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };

  return (
    <fieldset
      ref={ref as React.Ref<HTMLFieldSetElement>}
      aria-describedby={error ? `${descId} ${errId}` : descId}
      className="space-y-1.5 border border-mist/30 rounded p-2"
    >
      <legend className="text-xs font-semibold text-bone px-1">{meta.label}</legend>
      <p id={descId} className="text-[11px] text-mist">
        {meta.description}
      </p>

      {STANDARD_FIELDS.map((fieldKey) => (
        <div key={fieldKey} className="flex items-center gap-2">
          <label htmlFor={`${id}-${fieldKey}`} className="w-20 text-xs text-mist capitalize">
            {fieldKey}
          </label>
          <input
            id={`${id}-${fieldKey}`}
            type="text"
            value={mapObj[fieldKey] ?? ''}
            placeholder={fieldKey}
            onChange={(e) => handleFieldChange(fieldKey, e.target.value)}
            className="flex-1 rounded bg-raised border border-mist/40 px-2 py-1 text-xs text-bone"
          />
        </div>
      ))}

      {hint && <p className="text-[11px] text-pumpkin">{hint}</p>}
      {error && (
        <p id={errId} className="text-[11px] text-bloodText">
          {error}
        </p>
      )}
    </fieldset>
  );
});
