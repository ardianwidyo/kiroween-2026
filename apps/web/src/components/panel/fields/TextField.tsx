import { forwardRef } from 'react';
import type { FieldWidgetProps } from './UrlField';

export const TextField = forwardRef<HTMLInputElement, FieldWidgetProps>(function TextField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const strVal =
    typeof value === 'string'
      ? value
      : typeof meta.default === 'string' && value === undefined
        ? meta.default
        : '';

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-bone">
        {meta.label}
      </label>
      <input
        ref={ref}
        id={id}
        type="text"
        value={strVal}
        maxLength={meta.maxLength}
        aria-describedby={error ? `${descId} ${errId}` : descId}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded bg-raised border px-2 py-1 text-xs text-bone ${
          error ? 'border-blood' : 'border-mist/40'
        }`}
      />
      <p id={descId} className="text-[11px] text-mist">
        {meta.description}
      </p>
      {hint && <p className="text-[11px] text-pumpkin">{hint}</p>}
      {error && (
        <p id={errId} className="text-[11px] text-bloodText">
          {error}
        </p>
      )}
    </div>
  );
});
