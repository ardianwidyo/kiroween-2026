import dagre from '@dagrejs/dagre';
import type { Pipe } from '../pipe/schema';

export type NodeId = string;
export type Layout = Readonly<Record<NodeId, { readonly x: number; readonly y: number }>>;

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 96;

export function autoLayout(pipe: Pipe, existing?: Layout): Layout {
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: 'LR',
    nodesep: 48,
    ranksep: 88,
    marginx: 32,
    marginy: 32,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of pipe.nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  const nodeIds = new Set(pipe.nodes.map((n) => n.id));
  for (const edge of pipe.edges) {
    if (nodeIds.has(edge.from) && nodeIds.has(edge.to) && edge.from !== edge.to) {
      g.setEdge(edge.from, edge.to);
    }
  }

  dagre.layout(g);

  const result: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const node of pipe.nodes) {
    const existingPos = existing?.[node.id];
    if (existingPos && Number.isFinite(existingPos.x) && Number.isFinite(existingPos.y)) {
      result[node.id] = { x: existingPos.x, y: existingPos.y };
    } else {
      const laidOut = g.node(node.id);
      const x = laidOut ? Math.round(laidOut.x - NODE_WIDTH / 2) : 0;
      const y = laidOut ? Math.round(laidOut.y - NODE_HEIGHT / 2) : 0;
      result[node.id] = { x, y };
    }
  }

  return result;
}
