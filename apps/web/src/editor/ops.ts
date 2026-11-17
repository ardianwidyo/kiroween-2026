import { CATALOG } from '../pipe/catalog';
import { findCycleIn } from '../pipe/checks';
import type { NodeType, Pipe, PipeNode } from '../pipe/schema';
import { autoLayout } from './layout';
import type { EditorDoc } from './store';

export type ConnectRefusalReason =
  | 'self'
  | 'from_output'
  | 'to_source'
  | 'input_full'
  | 'duplicate'
  | 'cycle'
  | 'too_many_edges'
  | 'unknown_node';

export interface OpRefusal {
  readonly ok: false;
  readonly reason: string;
  readonly message: string;
}

export type OpResult<T = EditorDoc> =
  { readonly ok: true; readonly value: T; readonly addedNodeId?: string } | OpRefusal;

const NODE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const MAX_NODES = 50;
const MAX_EDGES = 100;
const MAX_LABEL_LEN = 60;

export function uniqueId(nodeType: NodeType, existingIds: ReadonlySet<string>): string {
  const base = nodeType.startsWith('source.')
    ? nodeType.slice('source.'.length)
    : nodeType === 'output'
      ? 'out'
      : nodeType;

  if (!existingIds.has(base)) {
    return base;
  }
  let counter = 2;
  while (existingIds.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function canConnect(
  doc: EditorDoc,
  from: string,
  to: string,
): { readonly ok: true } | OpRefusal {
  const fromNode = doc.pipe.nodes.find((n) => n.id === from);
  const toNode = doc.pipe.nodes.find((n) => n.id === to);

  if (!fromNode || !toNode) {
    return {
      ok: false,
      reason: 'unknown_node',
      message: 'Both nodes must exist on the canvas',
    };
  }

  if (from === to) {
    return {
      ok: false,
      reason: 'self',
      message: "A node can't feed itself",
    };
  }

  if (fromNode.type === 'output') {
    return {
      ok: false,
      reason: 'from_output',
      message: 'The output is the end of the pipe',
    };
  }

  if (toNode.type.startsWith('source.')) {
    return {
      ok: false,
      reason: 'to_source',
      message: "Sources don't take inputs",
    };
  }

  if (doc.pipe.edges.some((e) => e.from === from && e.to === to)) {
    return {
      ok: false,
      reason: 'duplicate',
      message: 'Those nodes are already connected',
    };
  }

  const targetEntry = CATALOG[toNode.type];
  if (targetEntry.inputs.max !== null) {
    const currentInputs = doc.pipe.edges.filter((e) => e.to === to).length;
    if (currentInputs >= targetEntry.inputs.max) {
      const label = toNode.label?.trim() || toNode.id;
      return {
        ok: false,
        reason: 'input_full',
        message: `${label} takes only one input — remove its current connection first`,
      };
    }
  }

  if (doc.pipe.edges.length >= MAX_EDGES) {
    return {
      ok: false,
      reason: 'too_many_edges',
      message: 'A pipe can have at most 100 connections',
    };
  }

  const candidateEdges: [string, string][] = [
    ...doc.pipe.edges.map((e): [string, string] => [e.from, e.to]),
    [from, to],
  ];
  const cycle = findCycleIn(
    doc.pipe.nodes.map((n) => n.id),
    candidateEdges,
  );
  if (cycle !== null) {
    return {
      ok: false,
      reason: 'cycle',
      message: 'That would make the spirits loop forever',
    };
  }

  return { ok: true };
}

export function addNode(
  doc: EditorDoc,
  nodeType: NodeType,
  position?: { readonly x: number; readonly y: number },
): OpResult {
  if (doc.pipe.nodes.length >= MAX_NODES) {
    return {
      ok: false,
      reason: 'too_many_nodes',
      message: 'A pipe can have at most 50 nodes',
    };
  }

  if (nodeType === 'output' && doc.pipe.nodes.some((n) => n.type === 'output')) {
    return {
      ok: false,
      reason: 'second_output',
      message: 'A pipe can have only one output node',
    };
  }

  const existingIds = new Set(doc.pipe.nodes.map((n) => n.id));
  const id = uniqueId(nodeType, existingIds);
  const entry = CATALOG[nodeType];
  const newNode = {
    id,
    type: nodeType,
    label: entry.title,
    config: structuredClone(entry.defaultConfig),
  } as unknown as PipeNode;

  const nextPipe: Pipe = {
    ...doc.pipe,
    nodes: [...doc.pipe.nodes.map((n) => structuredClone(n)), newNode] as unknown as Pipe['nodes'],
    edges: doc.pipe.edges.map((e) => ({ ...e })),
  };

  const pos = position ?? { x: 160, y: 160 };
  const nextLayout = {
    ...doc.layout,
    [id]: { x: Math.round(pos.x), y: Math.round(pos.y) },
  };

  return {
    ok: true,
    value: { pipe: nextPipe, layout: nextLayout },
    addedNodeId: id,
  };
}

export function removeNode(doc: EditorDoc, id: string): OpResult {
  const target = doc.pipe.nodes.find((n) => n.id === id);
  if (!target) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  if (target.type === 'output') {
    const outputCount = doc.pipe.nodes.filter((n) => n.type === 'output').length;
    if (outputCount <= 1) {
      return {
        ok: false,
        reason: 'only_output',
        message: 'Every pipe needs an output node',
      };
    }
  }

  const nextNodes = doc.pipe.nodes.filter((n) => n.id !== id).map((n) => structuredClone(n));
  const nextEdges = doc.pipe.edges
    .filter((e) => e.from !== id && e.to !== id)
    .map((e) => ({ ...e }));

  const nextLayout: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const [k, v] of Object.entries(doc.layout)) {
    if (k !== id) {
      nextLayout[k] = { x: v.x, y: v.y };
    }
  }

  return {
    ok: true,
    value: {
      pipe: { ...doc.pipe, nodes: nextNodes as Pipe['nodes'], edges: nextEdges },
      layout: nextLayout,
    },
  };
}

export function duplicateNode(doc: EditorDoc, id: string): OpResult {
  const source = doc.pipe.nodes.find((n) => n.id === id);
  if (!source) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  if (doc.pipe.nodes.length >= MAX_NODES) {
    return {
      ok: false,
      reason: 'too_many_nodes',
      message: 'A pipe can have at most 50 nodes',
    };
  }

  if (source.type === 'output') {
    return {
      ok: false,
      reason: 'second_output',
      message: 'A pipe can have only one output node',
    };
  }

  const existingIds = new Set(doc.pipe.nodes.map((n) => n.id));
  const newId = uniqueId(source.type, existingIds);
  const cloned = {
    ...structuredClone(source),
    id: newId,
  } as PipeNode;

  const origPos = doc.layout[id] ?? { x: 160, y: 160 };
  const nextPipe: Pipe = {
    ...doc.pipe,
    nodes: [...doc.pipe.nodes.map((n) => structuredClone(n)), cloned] as unknown as Pipe['nodes'],
    edges: doc.pipe.edges.map((e) => ({ ...e })),
  };
  const nextLayout = {
    ...doc.layout,
    [newId]: { x: origPos.x + 40, y: origPos.y + 40 },
  };

  return {
    ok: true,
    value: { pipe: nextPipe, layout: nextLayout },
    addedNodeId: newId,
  };
}

export function updateConfig(
  doc: EditorDoc,
  id: string,
  config: Readonly<Record<string, unknown>>,
): OpResult {
  const exists = doc.pipe.nodes.some((n) => n.id === id);
  if (!exists) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  const nextNodes = doc.pipe.nodes.map((n) => {
    if (n.id !== id) return structuredClone(n);
    return {
      ...structuredClone(n),
      config: structuredClone(config),
    } as unknown as PipeNode;
  });

  return {
    ok: true,
    value: {
      pipe: {
        ...doc.pipe,
        nodes: nextNodes as Pipe['nodes'],
        edges: doc.pipe.edges.map((e) => ({ ...e })),
      },
      layout: { ...doc.layout },
    },
  };
}

export function relabel(doc: EditorDoc, id: string, label: string): OpResult {
  if (label.length > MAX_LABEL_LEN) {
    return {
      ok: false,
      reason: 'label_too_long',
      message: 'Labels can be at most 60 characters',
    };
  }

  const exists = doc.pipe.nodes.some((n) => n.id === id);
  if (!exists) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  const nextNodes = doc.pipe.nodes.map((n) => {
    if (n.id !== id) return structuredClone(n);
    const copy = structuredClone(n) as unknown as Record<string, unknown>;
    if (label.trim() === '') {
      delete copy['label'];
    } else {
      copy['label'] = label;
    }
    return copy as unknown as PipeNode;
  });

  return {
    ok: true,
    value: {
      pipe: {
        ...doc.pipe,
        nodes: nextNodes as Pipe['nodes'],
        edges: doc.pipe.edges.map((e) => ({ ...e })),
      },
      layout: { ...doc.layout },
    },
  };
}

export function renameNode(doc: EditorDoc, id: string, newId: string): OpResult {
  if (!NODE_ID_RE.test(newId)) {
    return {
      ok: false,
      reason: 'invalid_id',
      message:
        'Node id must start with a letter and use only letters, digits, _ or - (max 40 chars)',
    };
  }

  if (id === newId) {
    return {
      ok: true,
      value: {
        pipe: structuredClone(doc.pipe),
        layout: { ...doc.layout },
      },
    };
  }

  if (!doc.pipe.nodes.some((n) => n.id === id)) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  if (doc.pipe.nodes.some((n) => n.id === newId)) {
    return {
      ok: false,
      reason: 'duplicate_id',
      message: `A node named '${newId}' already exists`,
    };
  }

  const nextNodes = doc.pipe.nodes.map((n) => {
    const copy = structuredClone(n);
    if (copy.id === id) {
      return { ...copy, id: newId };
    }
    return copy;
  });

  const nextEdges = doc.pipe.edges.map((e) => ({
    from: e.from === id ? newId : e.from,
    to: e.to === id ? newId : e.to,
  }));

  const nextLayout: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const [k, v] of Object.entries(doc.layout)) {
    nextLayout[k === id ? newId : k] = { x: v.x, y: v.y };
  }

  return {
    ok: true,
    value: {
      pipe: { ...doc.pipe, nodes: nextNodes as Pipe['nodes'], edges: nextEdges },
      layout: nextLayout,
    },
  };
}

export function addEdge(doc: EditorDoc, from: string, to: string): OpResult {
  const check = canConnect(doc, from, to);
  if (!check.ok) {
    return check;
  }

  return {
    ok: true,
    value: {
      pipe: {
        ...doc.pipe,
        nodes: doc.pipe.nodes.map((n) => structuredClone(n)) as Pipe['nodes'],
        edges: [...doc.pipe.edges.map((e) => ({ ...e })), { from, to }],
      },
      layout: { ...doc.layout },
    },
  };
}

export function removeEdge(doc: EditorDoc, from: string, to: string): OpResult {
  const exists = doc.pipe.edges.some((e) => e.from === from && e.to === to);
  if (!exists) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Connection ${from} -> ${to} does not exist`,
    };
  }

  return {
    ok: true,
    value: {
      pipe: {
        ...doc.pipe,
        nodes: doc.pipe.nodes.map((n) => structuredClone(n)) as Pipe['nodes'],
        edges: doc.pipe.edges
          .filter((e) => !(e.from === from && e.to === to))
          .map((e) => ({ ...e })),
      },
      layout: { ...doc.layout },
    },
  };
}

export function reorderMergeInputs(
  doc: EditorDoc,
  mergeId: string,
  orderedFromIds: readonly string[],
): OpResult {
  const mergeNode = doc.pipe.nodes.find((n) => n.id === mergeId);
  if (!mergeNode || mergeNode.type !== 'merge') {
    return {
      ok: false,
      reason: 'not_merge',
      message: `Node '${mergeId}' is not a merge node`,
    };
  }

  const currentInputs = doc.pipe.edges.filter((e) => e.to === mergeId).map((e) => e.from);

  if (
    currentInputs.length !== orderedFromIds.length ||
    [...currentInputs].sort().join(',') !== [...orderedFromIds].sort().join(',')
  ) {
    return {
      ok: false,
      reason: 'invalid_permutation',
      message: 'Reordered inputs must match the current merge inputs',
    };
  }

  let mergeIdx = 0;
  const nextEdges = doc.pipe.edges.map((e) => {
    if (e.to !== mergeId) {
      return { ...e };
    }
    const nextFrom = orderedFromIds[mergeIdx]!;
    mergeIdx += 1;
    return { from: nextFrom, to: mergeId };
  });

  return {
    ok: true,
    value: {
      pipe: {
        ...doc.pipe,
        nodes: doc.pipe.nodes.map((n) => structuredClone(n)) as Pipe['nodes'],
        edges: nextEdges,
      },
      layout: { ...doc.layout },
    },
  };
}

export function moveNode(
  doc: EditorDoc,
  id: string,
  position: { readonly x: number; readonly y: number },
): OpResult {
  if (!doc.pipe.nodes.some((n) => n.id === id)) {
    return {
      ok: false,
      reason: 'not_found',
      message: `Node '${id}' was not found`,
    };
  }

  return {
    ok: true,
    value: {
      pipe: structuredClone(doc.pipe),
      layout: {
        ...doc.layout,
        [id]: { x: Math.round(position.x), y: Math.round(position.y) },
      },
    },
  };
}

export function tidyLayout(doc: EditorDoc): OpResult {
  const clonedPipe = structuredClone(doc.pipe);
  return {
    ok: true,
    value: {
      pipe: clonedPipe,
      layout: autoLayout(clonedPipe),
    },
  };
}
