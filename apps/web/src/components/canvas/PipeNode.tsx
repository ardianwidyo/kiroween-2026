import { Handle, Position, type NodeProps } from '@xyflow/react';
import { CATALOG } from '../../pipe/catalog';
import type { NodeType } from '../../pipe/schema';
import type { NodeDisplayStatus, NodeVisualEffect } from '../../run/display';
import type { NodeError } from '../../run/guards';
import { TombstoneCard } from '../TombstoneCard';

export interface PipeNodeData extends Record<string, unknown> {
  readonly nodeId: string;
  readonly nodeType: NodeType;
  readonly label?: string;
  readonly displayStatus: NodeDisplayStatus;
  readonly badge: string;
  readonly effect: NodeVisualEffect;
  readonly count?: number;
  readonly truncated: boolean;
  readonly stale: boolean;
  readonly materialize: boolean;
  /** True for a source whose address the medium chose from the feed catalog. */
  readonly fromCatalog?: boolean;
  /** True on the share page: a cursed node shows no way to fix it. */
  readonly readOnly?: boolean;
  readonly error?: NodeError;
  readonly issueCode?: string;
  readonly issuePath?: string;
}

const KIND_ICONS: Readonly<Record<string, string>> = {
  source: '🕸️',
  operator: '⚗️',
  output: '⚰️',
};

export function PipeNodeCard({
  data,
  selected,
}: {
  readonly data: PipeNodeData;
  readonly selected: boolean;
}) {
  const catalogEntry = CATALOG[data.nodeType];
  const displayName = data.label?.trim() || data.nodeId;
  const typeTitle = catalogEntry.title;
  const hasCount = data.count !== undefined;
  const baseLabel = hasCount
    ? `${displayName} — ${typeTitle}, ${data.displayStatus}, ${data.count} items`
    : `${displayName} — ${typeTitle}, ${data.displayStatus}`;
  const ariaLabel = data.fromCatalog
    ? `${baseLabel}, address chosen by the medium from the catalog`
    : baseLabel;

  const showInputHandle = catalogEntry.inputs.max !== 0;
  const showOutputHandle = data.nodeType !== 'output';

  if (data.displayStatus === 'cursed' || data.effect === 'tombstone') {
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        tabIndex={0}
        data-testid={`pipe-node-card-${data.nodeId}`}
        className={`relative w-[220px] min-h-[96px] ${data.materialize ? 'materialize' : ''}`}
      >
        {showInputHandle && (
          <Handle
            type="target"
            position={Position.Left}
            className="!w-3 !h-3 !bg-blood !border-bone"
          />
        )}
        <TombstoneCard
          nodeId={data.nodeId}
          nodeType={data.nodeType}
          label={displayName}
          typeTitle={typeTitle}
          message={data.error?.message ?? 'This node is cursed'}
          hint={data.error?.hint}
          code={data.error?.code ?? data.issueCode ?? 'error'}
          path={data.issuePath}
          selected={selected}
          readOnly={data.readOnly === true}
        />
        {showOutputHandle && (
          <Handle
            type="source"
            position={Position.Right}
            className="!w-3 !h-3 !bg-blood !border-bone"
          />
        )}
      </div>
    );
  }

  const effectClasses =
    data.effect === 'ectoplasm'
      ? 'ectoplasm border-ectoplasm'
      : data.effect === 'blood'
        ? 'border-blood shadow-blood'
        : data.effect === 'dimmed'
          ? 'opacity-60 border-mist/40'
          : 'border-mist/40';

  const selectedRing = selected ? 'ring-2 ring-pumpkin' : '';
  const materializeClass = data.materialize ? 'materialize' : '';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      tabIndex={0}
      data-testid={`pipe-node-card-${data.nodeId}`}
      className={`w-[220px] h-[96px] overflow-hidden rounded-md bg-raised border px-3 py-2 flex flex-col justify-between text-bone select-none ${effectClasses} ${selectedRing} ${materializeClass}`}
    >
      {showInputHandle && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-3 !h-3 !bg-ectoplasm !border-crypt"
        />
      )}

      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-xs text-mist truncate flex items-center gap-1">
          <span aria-hidden="true">{KIND_ICONS[catalogEntry.kind] ?? '👻'}</span>
          <span className="truncate">{typeTitle}</span>
        </span>
        {data.fromCatalog && (
          <span
            data-testid={`catalog-tag-${data.nodeId}`}
            className="text-[10px] px-1 rounded bg-surface text-mist border border-mist/40 shrink-0"
          >
            from the catalog
          </span>
        )}
        {data.truncated && (
          <span className="text-[10px] px-1 rounded bg-surface text-pumpkin shrink-0">
            truncated
          </span>
        )}
      </div>

      <div className="font-semibold text-sm text-bone truncate" title={displayName}>
        {displayName}
      </div>

      <div
        className={`flex items-center justify-between gap-1 text-xs min-w-0 ${
          data.stale ? 'opacity-60' : ''
        }`}
      >
        <span
          className={`truncate ${
            data.displayStatus === 'alive' || data.displayStatus === 'partial'
              ? 'text-ectoplasm'
              : data.displayStatus === 'invalid'
                ? 'text-bloodText'
                : 'text-mist'
          }`}
        >
          {data.badge}
        </span>
        {data.stale && hasCount && (
          <span className="text-[10px] text-pumpkin shrink-0">Out of date</span>
        )}
      </div>

      {showOutputHandle && (
        <Handle
          type="source"
          position={Position.Right}
          className="!w-3 !h-3 !bg-ectoplasm !border-crypt"
        />
      )}
    </div>
  );
}

export function PipeNode(props: NodeProps) {
  return (
    <PipeNodeCard data={props.data as unknown as PipeNodeData} selected={Boolean(props.selected)} />
  );
}
