const BUTTON =
  'px-2.5 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone disabled:opacity-50';

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard blocked: the field is still selectable by hand.
  }
}

export interface CopyFieldProps {
  readonly testId: string;
  readonly copyTestId: string;
  readonly label: string;
  readonly value: string;
  readonly onCopied: () => void;
}

/** A read-only text field with a Copy button; the text is plain, never markup. */
export function CopyField({ testId, copyTestId, label, value, onCopied }: CopyFieldProps) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-mist w-20 shrink-0" htmlFor={`${testId}-field`}>
        {label}
      </label>
      <input
        id={`${testId}-field`}
        readOnly
        value={value}
        data-testid={testId}
        onFocus={(e) => {
          e.currentTarget.select();
        }}
        className="flex-1 min-w-0 bg-raised text-bone border border-mist/40 rounded px-2 py-1 text-xs"
      />
      <button
        type="button"
        data-testid={copyTestId}
        aria-label={`Copy ${label}`}
        onClick={() => {
          void copyText(value).then(onCopied);
        }}
        className={BUTTON}
      >
        Copy
      </button>
    </div>
  );
}
