import { forwardRef } from 'react';
import type { FieldWidgetProps } from './UrlField';

type MapOpItem =
  | { rename: { from: string; to: string } }
  | { copy: { from: string; to: string } }
  | { set: { field: string; value: string | number | boolean | null } }
  | { remove: { field: string } };

function getOpKind(op: MapOpItem): 'rename' | 'copy' | 'set' | 'remove' {
  if ('rename' in op) return 'rename';
  if ('copy' in op) return 'copy';
  if ('set' in op) return 'set';
  return 'remove';
}

function defaultOpForKind(kind: 'rename' | 'copy' | 'set' | 'remove'): MapOpItem {
  switch (kind) {
    case 'rename':
      return { rename: { from: 'summary', to: 'description' } };
    case 'copy':
      return { copy: { from: 'title', to: 'headline' } };
    case 'set':
      return { set: { field: 'tag', value: 'haunted' } };
    case 'remove':
      return { remove: { field: 'summary' } };
  }
}

export const OpsListField = forwardRef<HTMLDivElement, FieldWidgetProps>(function OpsListField(
  { id, meta, value, error, hint, onChange },
  ref,
) {
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const ops: MapOpItem[] = Array.isArray(value) ? (value as MapOpItem[]) : [];

  const updateOp = (index: number, nextOp: MapOpItem) => {
    const next = [...ops];
    next[index] = nextOp;
    onChange(next);
  };

  const moveOp = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= ops.length) return;
    const next = [...ops];
    const tmp = next[index]!;
    next[index] = next[target]!;
    next[target] = tmp;
    onChange(next);
  };

  return (
    <div ref={ref} tabIndex={-1} className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-bone">{meta.label}</span>
        <button
          type="button"
          onClick={() => onChange([...ops, defaultOpForKind('rename')])}
          className="text-[11px] px-1.5 py-0.5 rounded bg-raised text-ectoplasm border border-ectoplasm/40"
        >
          + Add op
        </button>
      </div>

      <p id={descId} className="text-[11px] text-mist">
        {meta.description}
      </p>

      {ops.map((op, idx) => {
        const kind = getOpKind(op);
        return (
          <div
            key={idx}
            className="rounded bg-raised border border-mist/30 p-2 space-y-1.5 text-xs"
          >
            <div className="flex items-center justify-between gap-1">
              <select
                aria-label={`Operation ${idx + 1} type`}
                value={kind}
                onChange={(e) =>
                  updateOp(
                    idx,
                    defaultOpForKind(e.target.value as 'rename' | 'copy' | 'set' | 'remove'),
                  )
                }
                className="rounded bg-surface border border-mist/40 px-1.5 py-0.5 text-xs text-bone"
              >
                <option value="rename">rename</option>
                <option value="copy">copy</option>
                <option value="set">set</option>
                <option value="remove">remove</option>
              </select>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Move op ${idx + 1} up`}
                  disabled={idx === 0}
                  onClick={() => moveOp(idx, -1)}
                  className="px-1 text-mist disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move op ${idx + 1} down`}
                  disabled={idx === ops.length - 1}
                  onClick={() => moveOp(idx, 1)}
                  className="px-1 text-mist disabled:opacity-40"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Remove op ${idx + 1}`}
                  disabled={ops.length <= 1}
                  onClick={() => onChange(ops.filter((_, i) => i !== idx))}
                  className="px-1 text-bloodText disabled:opacity-40"
                >
                  ×
                </button>
              </div>
            </div>

            {('rename' in op || 'copy' in op) && (
              <div className="grid grid-cols-2 gap-1">
                <input
                  type="text"
                  aria-label={`Op ${idx + 1} from`}
                  value={'rename' in op ? op.rename.from : op.copy.from}
                  placeholder="from"
                  onChange={(e) => {
                    const val = e.target.value;
                    if ('rename' in op) {
                      updateOp(idx, {
                        rename: { from: val, to: op.rename.to },
                      });
                    } else {
                      updateOp(idx, {
                        copy: { from: val, to: op.copy.to },
                      });
                    }
                  }}
                  className="rounded bg-surface border border-mist/40 px-1.5 py-1 text-xs text-bone"
                />
                <input
                  type="text"
                  aria-label={`Op ${idx + 1} to`}
                  value={'rename' in op ? op.rename.to : op.copy.to}
                  placeholder="to"
                  onChange={(e) => {
                    const val = e.target.value;
                    if ('rename' in op) {
                      updateOp(idx, {
                        rename: { from: op.rename.from, to: val },
                      });
                    } else {
                      updateOp(idx, {
                        copy: { from: op.copy.from, to: val },
                      });
                    }
                  }}
                  className="rounded bg-surface border border-mist/40 px-1.5 py-1 text-xs text-bone"
                />
              </div>
            )}

            {'set' in op && (
              <div className="grid grid-cols-2 gap-1">
                <input
                  type="text"
                  aria-label={`Op ${idx + 1} field`}
                  value={op.set.field}
                  placeholder="field"
                  onChange={(e) =>
                    updateOp(idx, {
                      set: { field: e.target.value, value: op.set.value },
                    })
                  }
                  className="rounded bg-surface border border-mist/40 px-1.5 py-1 text-xs text-bone"
                />
                <input
                  type="text"
                  aria-label={`Op ${idx + 1} value`}
                  value={String(op.set.value ?? '')}
                  placeholder="value"
                  onChange={(e) =>
                    updateOp(idx, {
                      set: { field: op.set.field, value: e.target.value },
                    })
                  }
                  className="rounded bg-surface border border-mist/40 px-1.5 py-1 text-xs text-bone"
                />
              </div>
            )}

            {'remove' in op && (
              <input
                type="text"
                aria-label={`Op ${idx + 1} field`}
                value={op.remove.field}
                placeholder="field"
                onChange={(e) => updateOp(idx, { remove: { field: e.target.value } })}
                className="w-full rounded bg-surface border border-mist/40 px-1.5 py-1 text-xs text-bone"
              />
            )}
          </div>
        );
      })}

      {hint && <p className="text-[11px] text-pumpkin">{hint}</p>}
      {error && (
        <p id={errId} className="text-[11px] text-bloodText">
          {error}
        </p>
      )}
    </div>
  );
});
