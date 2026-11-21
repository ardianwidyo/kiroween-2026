import type { NodeType } from '../pipe/schema';
import { fixTarget } from '../run/fixTarget';
import { useEditorStore } from '../editor/store';

export interface TombstoneCardProps {
  readonly nodeId: string;
  readonly nodeType: NodeType;
  readonly label: string;
  readonly typeTitle: string;
  readonly message: string;
  readonly hint?: string | undefined;
  readonly code: string;
  readonly path?: string | undefined;
  readonly selected?: boolean;
  /** On the share page: nothing can be fixed here, so there is no Exorcise button. */
  readonly readOnly?: boolean;
}

export function TombstoneCard({
  nodeId,
  nodeType,
  label,
  typeTitle,
  message,
  hint,
  code,
  path,
  selected = false,
  readOnly = false,
}: TombstoneCardProps) {
  const requestFieldFocus = useEditorStore((s) => s.requestFieldFocus);

  const handleExorcise = (e: React.MouseEvent) => {
    e.stopPropagation();
    const targetField = fixTarget(nodeType, code, path);
    requestFieldFocus(nodeId, targetField, hint);
  };

  return (
    <div
      data-testid={`tombstone-card-${nodeId}`}
      className={`tombstone w-[220px] min-h-[112px] bg-raised border-2 border-blood px-3 pt-3 pb-2 flex flex-col justify-between gap-1 text-bone shadow-blood ${
        selected ? 'ring-2 ring-pumpkin' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold text-bloodText flex items-center gap-1">
          <svg
            aria-hidden="true"
            width="12"
            height="12"
            viewBox="0 0 16 16"
            className="shrink-0 stroke-blood fill-none"
          >
            <path d="M8 1 L6 6 L10 9 L7 15" strokeWidth="1.75" />
          </svg>
          <span>Cursed</span>
        </span>
        <span className="text-[11px] text-mist truncate">{typeTitle}</span>
      </div>

      <div className="text-xs font-semibold text-bone truncate" title={label}>
        {label}
      </div>

      <p className="text-xs text-bloodText leading-snug break-words">{message}</p>

      {hint && <p className="text-[11px] text-mist leading-snug break-words">{hint}</p>}

      {readOnly ? (
        <p
          data-testid={`tombstone-readonly-${nodeId}`}
          className="text-[11px] text-mist leading-snug"
        >
          This page is read-only. Open a copy in the editor to fix it.
        </p>
      ) : (
        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={handleExorcise}
            className="px-2 py-0.5 text-xs font-semibold rounded bg-surface text-ectoplasm border border-ectoplasm/50 hover:bg-crypt"
          >
            Exorcise
          </button>
        </div>
      )}
    </div>
  );
}
