import { useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG } from '../../pipe/catalog';
import { runLocalChecks } from '../../pipe/checks';
import { fieldMeta, validateNode } from '../../pipe/schema';
import { useEditorStore } from '../../editor/store';
import { selectIsCatalogNode, useMediumStore } from '../../medium/store';
import { nodeDisplayStatus } from '../../run/display';
import { selectIsStale, useRunStore } from '../../run/store';
import { ConnectionsSection } from './ConnectionsSection';
import { FieldMapField } from './fields/FieldMapField';
import { KeyValueField } from './fields/KeyValueField';
import { NumberField } from './fields/NumberField';
import { OpsListField } from './fields/OpsListField';
import { SelectField } from './fields/SelectField';
import { TextField } from './fields/TextField';
import { ToggleField } from './fields/ToggleField';
import { UrlField } from './fields/UrlField';
import { PreviewList } from './PreviewList';

export function SidePanel() {
  const pipe = useEditorStore((s) => s.pipe);
  const catalogMarks = useMediumStore((s) => s.catalog);
  const selection = useEditorStore((s) => s.selection);
  const previewRevision = useEditorStore((s) => s.previewRevision);
  const focusedFieldRequest = useEditorStore((s) => s.focusedFieldRequest);
  const updateConfig = useEditorStore((s) => s.updateConfig);
  const relabel = useEditorStore((s) => s.relabel);
  const renameNode = useEditorStore((s) => s.renameNode);
  const removeNode = useEditorStore((s) => s.removeNode);
  const duplicateNode = useEditorStore((s) => s.duplicateNode);

  const result = useRunStore((s) => s.result);
  const resultRevision = useRunStore((s) => s.resultRevision);
  const stale = selectIsStale({ resultRevision }, previewRevision);

  const selectedNode = useMemo(() => {
    if (selection?.kind !== 'node') return undefined;
    return pipe.nodes.find((n) => n.id === selection.id);
  }, [pipe.nodes, selection]);

  const [idDraft, setIdDraft] = useState('');
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (selectedNode) {
      setIdDraft(selectedNode.id);
    }
  }, [selectedNode]);

  useEffect(() => {
    if (!focusedFieldRequest || !selectedNode) return;
    if (focusedFieldRequest.nodeId !== selectedNode.id) return;
    const targetEl = fieldRefs.current[focusedFieldRequest.fieldKey];
    if (targetEl) {
      targetEl.focus();
      if (targetEl instanceof HTMLInputElement) {
        targetEl.select();
      }
    }
  }, [focusedFieldRequest, selectedNode]);

  // Escape in SidePanel returns focus to the selected node on canvas
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !selectedNode) return;
      const panelEl = document.querySelector('aside[aria-label="Node settings"]');
      if (panelEl && panelEl.contains(document.activeElement)) {
        e.preventDefault();
        const card = document.querySelector<HTMLElement>(
          `[data-testid="pipe-node-card-${selectedNode.id}"]`,
        );
        const rfWrapper = card?.closest<HTMLElement>('.react-flow__node');
        (card ?? rfWrapper)?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode]);

  const localProblems = useMemo(() => runLocalChecks(pipe), [pipe]);

  if (!selectedNode) {
    return (
      <aside
        aria-label="Node settings"
        className="w-80 bg-surface border-l border-raised p-4 text-xs text-mist shrink-0"
      >
        Select a node on the canvas to inspect or edit its settings.
      </aside>
    );
  }

  const catalogEntry = CATALOG[selectedNode.type];
  const report = result?.nodes[selectedNode.id];
  const nodeErrors = validateNode(selectedNode);
  const hasLocalProblem =
    nodeErrors.length > 0 || localProblems.some((p) => p.nodeId === selectedNode.id);

  const display = nodeDisplayStatus(report, {
    stale,
    hasLocalProblem,
  });

  const configObj = (selectedNode.config ?? {}) as Record<string, unknown>;

  const fieldErrors: Record<string, string> = {};
  for (const err of nodeErrors) {
    const m = /^\/config\/([^/]+)/.exec(err.instancePath);
    if (m?.[1] && !fieldErrors[m[1]]) {
      fieldErrors[m[1]] = err.message ?? 'Invalid value';
    }
  }
  for (const prob of localProblems) {
    if (prob.nodeId === selectedNode.id && prob.path) {
      const m = /\/config\/([^/]+)/.exec(prob.path);
      if (m?.[1] && !fieldErrors[m[1]]) {
        fieldErrors[m[1]] = prob.message;
      }
    }
  }

  const visibleFields = catalogEntry.fields.filter((f) =>
    f.showWhen ? f.showWhen(configObj) : true,
  );

  const handleFieldChange = (key: string, nextVal: unknown) => {
    const nextConfig: Record<string, unknown> = { ...configObj };
    if (nextVal === undefined) {
      delete nextConfig[key];
    } else {
      nextConfig[key] = nextVal;
    }

    // When changing filter op, seed required defaults for the target op so it stays easy to edit
    if (selectedNode.type === 'filter' && key === 'op') {
      if (nextVal === 'dateBetween') {
        delete nextConfig['value'];
        if (!nextConfig['from'] && !nextConfig['to']) {
          nextConfig['from'] = '-P3D';
        }
      } else if (nextVal === 'contains' || nextVal === 'regex') {
        delete nextConfig['from'];
        delete nextConfig['to'];
        if (typeof nextConfig['value'] !== 'string') {
          nextConfig['value'] = '';
        }
      }
    }

    updateConfig(selectedNode.id, nextConfig);
  };

  const displayName = selectedNode.label?.trim() || selectedNode.id;

  return (
    <aside
      aria-label="Node settings"
      className="w-80 bg-surface border-l border-raised p-4 overflow-y-auto space-y-4 text-bone shrink-0"
    >
      <div className="space-y-1">
        <div className="text-xs text-mist">{catalogEntry.title}</div>
        <h2 className="font-display text-sm font-bold text-bone truncate">{displayName}</h2>
        <div
          className={`text-xs ${
            display.status === 'invalid' || display.status === 'cursed'
              ? 'text-bloodText'
              : 'text-ectoplasm'
          }`}
        >
          {display.badge}
        </div>
        {selectIsCatalogNode(catalogMarks, selectedNode.id) && (
          <p data-testid="catalog-note" className="text-[11px] text-pumpkin">
            This address was chosen by the medium from the catalog. Check that it is the feed you
            want.
          </p>
        )}
      </div>

      <form
        aria-label="Node configuration"
        onSubmit={(e) => e.preventDefault()}
        className="space-y-3"
      >
        <div className="space-y-1">
          <label
            htmlFor={`node-label-${selectedNode.id}`}
            className="block text-xs font-semibold text-bone"
          >
            Label
          </label>
          <input
            ref={(el) => {
              fieldRefs.current['label'] = el;
            }}
            id={`node-label-${selectedNode.id}`}
            type="text"
            maxLength={60}
            value={selectedNode.label ?? ''}
            onChange={(e) => relabel(selectedNode.id, e.target.value)}
            className="w-full rounded bg-raised border border-mist/40 px-2 py-1 text-xs text-bone"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={`node-id-${selectedNode.id}`}
            className="block text-xs font-semibold text-bone"
          >
            Node ID
          </label>
          <div className="flex gap-1">
            <input
              id={`node-id-${selectedNode.id}`}
              type="text"
              maxLength={40}
              value={idDraft}
              onChange={(e) => setIdDraft(e.target.value)}
              onBlur={() => {
                if (idDraft !== selectedNode.id) {
                  const ok = renameNode(selectedNode.id, idDraft);
                  if (!ok) setIdDraft(selectedNode.id);
                }
              }}
              className="flex-1 rounded bg-raised border border-mist/40 px-2 py-1 text-xs text-bone"
            />
          </div>
        </div>

        {visibleFields.map((spec) => {
          const meta = fieldMeta(spec.schemaPointer);
          if (!meta) return null;
          const controlId = `field-${selectedNode.id}-${spec.key}`;
          const errorMsg = fieldErrors[spec.key];
          const hintMsg =
            focusedFieldRequest?.nodeId === selectedNode.id &&
            focusedFieldRequest.fieldKey === spec.key
              ? (focusedFieldRequest.hint ?? report?.error?.hint)
              : undefined;

          const commonProps = {
            id: controlId,
            meta,
            value: configObj[spec.key],
            error: errorMsg,
            hint: hintMsg,
            onChange: (val: unknown) => handleFieldChange(spec.key, val),
          };

          switch (spec.widget) {
            case 'url':
              return (
                <UrlField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'text':
              return (
                <TextField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'select':
              return (
                <SelectField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'number':
              return (
                <NumberField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'toggle':
              return (
                <ToggleField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'keyValue':
              return (
                <KeyValueField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'fieldMap':
              return (
                <FieldMapField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
            case 'opsList':
              return (
                <OpsListField
                  key={spec.key}
                  ref={(el) => {
                    fieldRefs.current[spec.key] = el;
                  }}
                  {...commonProps}
                />
              );
          }
        })}
      </form>

      <ConnectionsSection
        ref={(el) => {
          fieldRefs.current['connections'] = el;
        }}
        node={selectedNode}
      />

      <PreviewList items={report?.preview ?? []} stale={stale} />

      <div className="flex items-center gap-2 border-t border-raised pt-3">
        <button
          type="button"
          onClick={() => duplicateNode(selectedNode.id)}
          className="flex-1 px-2 py-1 text-xs rounded bg-raised text-bone border border-mist/40 hover:border-bone"
        >
          Duplicate node
        </button>
        <button
          type="button"
          onClick={() => removeNode(selectedNode.id)}
          className="flex-1 px-2 py-1 text-xs rounded bg-raised text-bloodText border border-blood/60 hover:bg-blood/20"
        >
          Delete node
        </button>
      </div>
    </aside>
  );
}
