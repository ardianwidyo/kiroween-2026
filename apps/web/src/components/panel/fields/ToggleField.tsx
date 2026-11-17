import { forwardRef } from 'react';
import type { FieldWidgetProps } from './UrlField';

export const ToggleField = forwardRef<HTMLInputElement, FieldWidgetProps>(function ToggleField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const boolVal =
    typeof value === 'boolean' ? value : typeof meta.default === 'boolean' ? meta.default : false;

  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="flex items-center gap-2 text-xs font-semibold text-bone cursor-pointer"
      >
        <input
          ref={ref}
          id={id}
          type="checkbox"
          checked={boolVal}
          aria-describedby={error ? `${descId} ${errId}` : descId}
          aria-invalid={Boolean(error)}
          onChange={(e) => onChange(e.target.checked)}
          className="accent-ectoplasm"
        />
        <span>{meta.label}</span>
      </label>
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
