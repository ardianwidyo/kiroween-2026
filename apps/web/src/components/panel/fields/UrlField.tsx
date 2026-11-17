import { forwardRef } from 'react';
import type { FieldMetadata } from '../../../pipe/schema';

export interface FieldWidgetProps {
  readonly id: string;
  readonly meta: FieldMetadata;
  readonly value: unknown;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  readonly onChange: (nextValue: unknown) => void;
}

export const UrlField = forwardRef<HTMLInputElement, FieldWidgetProps>(function UrlField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const strVal = typeof value === 'string' ? value : '';

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-bone">
        {meta.label}
      </label>
      <input
        ref={ref}
        id={id}
        type="url"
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
