import {
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { autoLayout } from '../../editor/layout';
import { handleEditorKeyDown } from '../../editor/keyboard';
import { canConnect } from '../../editor/ops';
import { useEditorStore } from '../../editor/store';
import { selectIsCatalogNode, useMediumStore } from '../../medium/store';
import { CATALOG } from '../../pipe/catalog';
import { runLocalChecks } from '../../pipe/checks';
import type { NodeType } from '../../pipe/schema';
import { isEdgeFlowing, nodeDisplayStatus } from '../../run/display';
import { selectIsStale, useRunStore } from '../../run/store';
import { DND_MIME } from '../Palette';
import { ConnectDialog } from './ConnectDialog';
import { EctoplasmEdge } from './EctoplasmEdge';
import { FogOverlay } from './FogOverlay';
import { PipeNode, type PipeNodeData } from './PipeNode';

const nodeTypes = {
  pipeNode: PipeNode,
};

const edgeTypes = {
  ectoplasmEdge: EctoplasmEdge,
};

export interface PipeCanvasProps {
  readonly viewOnly?: boolean;
}

function PipeCanvasInner({ viewOnly = false }: PipeCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();
  // React Flow forgets a node's measured size whenever its node object is rebuilt, and only
  // measures again when the element resizes. Remembering the sizes and passing them back keeps
  // nodes from staying hidden when a rebuild lands just after a measurement.
  const measuredRef = useRef(new Map<string, { width: number; height: number }>());
  const pipe = useEditorStore((s) => s.pipe);
  const layout = useEditorStore((s) => s.layout);
  const selection = useEditorStore((s) => s.selection);
  const toast = useEditorStore((s) => s.toast);
  const select = useEditorStore((s) => s.select);
  const addNode = useEditorStore((s) => s.addNode);
  const removeNode = useEditorStore((s) => s.removeNode);
  const addEdge = useEditorStore((s) => s.addEdge);
  const removeEdge = useEditorStore((s) => s.removeEdge);
  const moveNode = useEditorStore((s) => s.moveNode);
  const tidyLayout = useEditorStore((s) => s.tidyLayout);
  const setToast = useEditorStore((s) => s.setToast);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const previewRevision = useEditorStore((s) => s.previewRevision);
  const materializeToken = useEditorStore((s) => s.materializeToken);
  const catalogMarks = useMediumStore((s) => s.catalog);

  const result = useRunStore((s) => s.result);
  const resultRevision = useRunStore((s) => s.resultRevision);
  const serviceIssues = useRunStore((s) => s.serviceIssues);
  const stale = selectIsStale({ resultRevision }, previewRevision);

  const [materializing, setMaterializing] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);

  useEffect(() => {
    if (materializeToken === 0) return;
    setMaterializing(true);
    const id = setTimeout(() => {
      setMaterializing(false);
    }, 400);
    return () => clearTimeout(id);
  }, [materializeToken]);

  // Global keyboard shortcuts & test connection helper
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewOnly) return;
      handleEditorKeyDown(e, {
        onOpenConnect: (nodeId) => setConnectSourceId(nodeId),
      });
    };

    const handleTestConnect = (e: Event) => {
      const detail = (e as CustomEvent<{ from: string; to: string }>).detail;
      if (detail?.from && detail?.to) {
        addEdge(detail.from, detail.to);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('phantom-test-connect', handleTestConnect);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('phantom-test-connect', handleTestConnect);
    };
  }, [viewOnly, undo, redo, addEdge]);

  const localProblems = useMemo(() => runLocalChecks(pipe), [pipe]);
  const computedLayout = useMemo(() => autoLayout(pipe, layout), [pipe, layout]);

  const upstreamLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const n of pipe.nodes) {
      map[n.id] = n.label?.trim() || n.id;
    }
    return map;
  }, [pipe.nodes]);

  const rfNodes: Node<PipeNodeData>[] = useMemo(() => {
    return pipe.nodes.map((n) => {
      const report = result?.nodes[n.id];
      const localNodeProblems = localProblems.filter((p) => p.nodeId === n.id);
      const serviceNodeIssue = serviceIssues.find((i) => i.nodeId === n.id);
      const hasLocalOrServiceProblem = localNodeProblems.length > 0 || Boolean(serviceNodeIssue);

      const display = nodeDisplayStatus(report, {
        stale,
        hasLocalProblem: hasLocalOrServiceProblem,
        upstreamLabels,
      });

      const pos = computedLayout[n.id] ?? { x: 0, y: 0 };
      const isSelected = selection?.kind === 'node' && selection.id === n.id;

      const nodeData: PipeNodeData = {
        nodeId: n.id,
        nodeType: n.type,
        ...(n.label !== undefined ? { label: n.label } : {}),
        displayStatus: display.status,
        badge: display.badge,
        effect: display.effect,
        ...(report ? { count: report.count } : {}),
        truncated: report?.truncated ?? false,
        stale,
        materialize: materializing,
        ...(viewOnly ? { readOnly: true } : {}),
        ...(selectIsCatalogNode(catalogMarks, n.id) ? { fromCatalog: true } : {}),
        ...(report?.error ? { error: report.error } : {}),
        ...(serviceNodeIssue
          ? {
              issueCode: serviceNodeIssue.code,
              ...(serviceNodeIssue.path !== undefined ? { issuePath: serviceNodeIssue.path } : {}),
            }
          : {}),
      };

      const measured = measuredRef.current.get(n.id);
      return {
        id: n.id,
        type: 'pipeNode',
        position: { x: pos.x, y: pos.y },
        selected: isSelected,
        data: nodeData,
        ...(measured ? { measured } : {}),
      };
    });
  }, [
    pipe.nodes,
    result,
    localProblems,
    serviceIssues,
    stale,
    upstreamLabels,
    computedLayout,
    selection,
    materializing,
    catalogMarks,
    viewOnly,
  ]);

  const rfEdges: Edge[] = useMemo(() => {
    return pipe.edges.map((e, idx) => {
      const fromReport = result?.nodes[e.from];
      const flowing = isEdgeFlowing(fromReport, stale);
      const isSelected =
        selection?.kind === 'edge' && selection.from === e.from && selection.to === e.to;
      return {
        id: `${e.from}->${e.to}#${idx}`,
        source: e.from,
        target: e.to,
        type: 'ectoplasmEdge',
        selected: isSelected,
        data: { flowing },
      };
    });
  }, [pipe.edges, result, stale, selection]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      for (const ch of changes) {
        if (ch.type === 'dimensions' && ch.dimensions) {
          measuredRef.current.set(ch.id, ch.dimensions);
        } else if (ch.type === 'remove') {
          measuredRef.current.delete(ch.id);
        }
      }
      if (viewOnly) return;
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position && !ch.dragging) {
          moveNode(ch.id, ch.position);
        } else if (ch.type === 'remove') {
          removeNode(ch.id);
        }
      }
    },
    [viewOnly, moveNode, removeNode],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (viewOnly) return;
      for (const ch of changes) {
        if (ch.type === 'remove') {
          const [from, rest] = ch.id.split('->');
          const to = rest?.split('#')[0];
          if (from && to) {
            removeEdge(from, to);
          }
        }
      }
    },
    [viewOnly, removeEdge],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (viewOnly) return;
      if (connection.source && connection.target) {
        addEdge(connection.source, connection.target);
      }
    },
    [viewOnly, addEdge],
  );

  const checkValidConnection = useCallback(
    (connection: Edge | Connection) => {
      if (!connection.source || !connection.target) return false;
      const check = canConnect(
        { pipe, layout: computedLayout },
        connection.source,
        connection.target,
      );
      if (!check.ok) {
        setToast(check.message);
        return false;
      }
      return true;
    },
    [pipe, computedLayout, setToast],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (viewOnly) return;
      const rawType = e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain');
      if (!rawType || !(rawType in CATALOG)) return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(rawType as NodeType, pos);
    },
    [viewOnly, screenToFlowPosition, addNode],
  );

  const isEmpty = !pipe.nodes.some((n) => n.type.startsWith('source.'));

  return (
    <div
      role="application"
      aria-label="Pipe canvas"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="flex-1 relative bg-crypt min-h-[360px]"
    >
      <FogOverlay />

      <ConnectDialog
        sourceNodeId={connectSourceId}
        open={connectSourceId !== null}
        onClose={() => setConnectSourceId(null)}
      />

      {toast && (
        <div
          role="alert"
          data-testid="canvas-toast"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-raised border border-pumpkin text-bone text-xs px-3 py-1.5 rounded shadow-pumpkin flex items-center gap-2"
        >
          <span>{toast}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="text-mist hover:text-bone"
          >
            ×
          </button>
        </div>
      )}

      {!viewOnly && (
        <div className="absolute top-3 right-3 z-20">
          <button
            type="button"
            onClick={() => tidyLayout()}
            className="px-2.5 py-1 text-xs rounded bg-surface border border-raised text-mist hover:text-bone"
          >
            Tidy up
          </button>
        </div>
      )}

      {isEmpty && (
        <div
          data-testid="empty-canvas-prompt"
          className="absolute inset-0 z-10 pointer-events-none flex items-center justify-center p-4"
        >
          <p className="bg-surface/90 border border-raised rounded px-4 py-2 text-xs text-mist">
            Drag a source from the Summoning circle, or open an example
          </p>
        </div>
      )}

      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={!viewOnly}
        nodesConnectable={!viewOnly}
        fitView
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        isValidConnection={checkValidConnection}
        onNodeClick={(_e, node) => {
          select({ kind: 'node', id: node.id });
        }}
        onEdgeClick={(_e, edge) => {
          select({ kind: 'edge', from: edge.source, to: edge.target });
        }}
        onPaneClick={() => {
          select(null);
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

export function PipeCanvas(props: PipeCanvasProps) {
  return (
    <ReactFlowProvider>
      <PipeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
