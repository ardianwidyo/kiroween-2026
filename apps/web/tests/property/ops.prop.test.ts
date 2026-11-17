import { describe, expect, it } from 'vitest';
import { fc } from './fc.config';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import restless from '../../../../packages/pipe-schema/examples/restless-earth-ledger.json';
import tremors from '../../../../packages/pipe-schema/examples/tremors-from-below.json';
import { createEmptyPipe, useEditorStore, type EditorDoc } from '../../src/editor/store';
import { autoLayout } from '../../src/editor/layout';
import { CATALOG, NODE_TYPES } from '../../src/pipe/catalog';
import { findCycleIn, runLocalChecks } from '../../src/pipe/checks';
import { validatePipe, type NodeType, type Pipe } from '../../src/pipe/schema';
import {
  addEdge,
  addNode,
  duplicateNode,
  moveNode,
  relabel,
  removeEdge,
  removeNode,
  renameNode,
  reorderMergeInputs,
  tidyLayout,
  updateConfig,
} from '../../src/editor/ops';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

type OpCmd =
  | { kind: 'addNode'; nodeType: NodeType; x: number; y: number }
  | { kind: 'removeNode'; idx: number }
  | { kind: 'duplicateNode'; idx: number }
  | { kind: 'relabel'; idx: number; label: string }
  | { kind: 'renameNode'; idx: number; newId: string }
  | { kind: 'addEdge'; fromIdx: number; toIdx: number }
  | { kind: 'removeEdge'; idx: number }
  | { kind: 'moveNode'; idx: number; x: number; y: number }
  | { kind: 'tidyLayout' }
  | { kind: 'updateLimit'; idx: number; count: number }
  | { kind: 'reorderMerge'; idx: number };

const opArbitrary: fc.Arbitrary<OpCmd> = fc.oneof(
  fc.record({
    kind: fc.constant('addNode' as const),
    nodeType: fc.constantFrom(...NODE_TYPES),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
  }),
  fc.record({
    kind: fc.constant('removeNode' as const),
    idx: fc.integer({ min: 0, max: 20 }),
  }),
  fc.record({
    kind: fc.constant('duplicateNode' as const),
    idx: fc.integer({ min: 0, max: 20 }),
  }),
  fc.record({
    kind: fc.constant('relabel' as const),
    idx: fc.integer({ min: 0, max: 20 }),
    label: fc.string({ maxLength: 70 }),
  }),
  fc.record({
    kind: fc.constant('renameNode' as const),
    idx: fc.integer({ min: 0, max: 20 }),
    newId: fc.constantFrom('alpha', 'beta_2', 'gamma-3', '1bad', 'hn', 'out'),
  }),
  fc.record({
    kind: fc.constant('addEdge' as const),
    fromIdx: fc.integer({ min: 0, max: 20 }),
    toIdx: fc.integer({ min: 0, max: 20 }),
  }),
  fc.record({
    kind: fc.constant('removeEdge' as const),
    idx: fc.integer({ min: 0, max: 20 }),
  }),
  fc.record({
    kind: fc.constant('moveNode' as const),
    idx: fc.integer({ min: 0, max: 20 }),
    x: fc.integer({ min: -200, max: 1200 }),
    y: fc.integer({ min: -200, max: 1200 }),
  }),
  fc.record({ kind: fc.constant('tidyLayout' as const) }),
  fc.record({
    kind: fc.constant('updateLimit' as const),
    idx: fc.integer({ min: 0, max: 20 }),
    count: fc.integer({ min: -5, max: 600 }),
  }),
  fc.record({
    kind: fc.constant('reorderMerge' as const),
    idx: fc.integer({ min: 0, max: 20 }),
  }),
);

function applyCmd(doc: EditorDoc, cmd: OpCmd) {
  const nodes = doc.pipe.nodes;
  const edges = doc.pipe.edges;
  switch (cmd.kind) {
    case 'addNode':
      return addNode(doc, cmd.nodeType, { x: cmd.x, y: cmd.y });
    case 'removeNode': {
      const target = nodes[cmd.idx % nodes.length];
      return removeNode(doc, target?.id ?? 'missing');
    }
    case 'duplicateNode': {
      const target = nodes[cmd.idx % nodes.length];
      return duplicateNode(doc, target?.id ?? 'missing');
    }
    case 'relabel': {
      const target = nodes[cmd.idx % nodes.length];
      return relabel(doc, target?.id ?? 'missing', cmd.label);
    }
    case 'renameNode': {
      const target = nodes[cmd.idx % nodes.length];
      return renameNode(doc, target?.id ?? 'missing', cmd.newId);
    }
    case 'addEdge': {
      const from = nodes[cmd.fromIdx % nodes.length];
      const to = nodes[cmd.toIdx % nodes.length];
      return addEdge(doc, from?.id ?? 'a', to?.id ?? 'b');
    }
    case 'removeEdge': {
      if (edges.length === 0) return removeEdge(doc, 'a', 'b');
      const e = edges[cmd.idx % edges.length]!;
      return removeEdge(doc, e.from, e.to);
    }
    case 'moveNode': {
      const target = nodes[cmd.idx % nodes.length];
      return moveNode(doc, target?.id ?? 'missing', { x: cmd.x, y: cmd.y });
    }
    case 'tidyLayout':
      return tidyLayout(doc);
    case 'updateLimit': {
      const target = nodes[cmd.idx % nodes.length];
      if (!target || target.type !== 'limit') {
        return { ok: false as const, reason: 'not_found' as const, message: 'skip' };
      }
      return updateConfig(doc, target.id, { count: cmd.count });
    }
    case 'reorderMerge': {
      const target = nodes[cmd.idx % nodes.length];
      if (!target || target.type !== 'merge') {
        return { ok: false as const, reason: 'not_found' as const, message: 'skip' };
      }
      const currentInputs = edges
        .filter((e) => e.to === target.id)
        .map((e) => e.from)
        .reverse();
      return reorderMergeInputs(doc, target.id, currentInputs);
    }
  }
}

describe('property: editor operations invariants', () => {
  const seeds: Pipe[] = [
    createEmptyPipe(),
    graveyard as unknown as Pipe,
    restless as unknown as Pipe,
    tremors as unknown as Pipe,
  ];

  it('maintains immutability, graph invariants, layout subset, SC-007 schema/local parity, and undo round-trip', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...seeds),
        fc.array(opArbitrary, { minLength: 1, maxLength: 15 }),
        (seedPipe, cmds) => {
          const initialPipe = structuredClone(seedPipe);
          let doc: EditorDoc = {
            pipe: initialPipe,
            layout: autoLayout(initialPipe),
          };

          useEditorStore.getState().replaceDocument(doc);

          for (const cmd of cmds) {
            deepFreeze(doc);
            const beforeSnap = {
              pipe: structuredClone(doc.pipe),
              layout: structuredClone(doc.layout),
            };

            const res = applyCmd(doc, cmd);
            if (!res.ok) continue;

            const nextDoc = res.value;

            // (b) Graph invariants: unique node ids, no edge points to missing node, no cycle, max inputs respected, exactly 1 output
            const nodeIds = nextDoc.pipe.nodes.map((n) => n.id);
            const idSet = new Set(nodeIds);
            expect(idSet.size).toBe(nodeIds.length);

            for (const e of nextDoc.pipe.edges) {
              expect(idSet.has(e.from)).toBe(true);
              expect(idSet.has(e.to)).toBe(true);
            }

            const cycle = findCycleIn(
              nodeIds,
              nextDoc.pipe.edges.map((e) => [e.from, e.to] as const),
            );
            expect(cycle).toBeNull();

            for (const n of nextDoc.pipe.nodes) {
              const maxIn = CATALOG[n.type].inputs.max;
              if (maxIn !== null) {
                const inCount = nextDoc.pipe.edges.filter((e) => e.to === n.id).length;
                expect(inCount).toBeLessThanOrEqual(maxIn);
              }
            }

            const outputs = nextDoc.pipe.nodes.filter((n) => n.type === 'output');
            expect(outputs).toHaveLength(1);

            // (c) Layout keys <= node ids
            for (const k of Object.keys(nextDoc.layout)) {
              expect(idSet.has(k)).toBe(true);
            }

            // (d) SC-007: either passes validatePipe or runLocalChecks flags it with a schema issue
            const ajvErrors = validatePipe(nextDoc.pipe);
            if (ajvErrors.length > 0) {
              const localProblems = runLocalChecks(nextDoc.pipe);
              expect(localProblems.some((p) => p.code === 'schema')).toBe(true);
            }

            // (e) Undo round-trip through store
            const pipeChanged = cmd.kind !== 'moveNode' && cmd.kind !== 'tidyLayout';
            useEditorStore.getState().commit(nextDoc, { pipeChanged });
            useEditorStore.getState().undo();
            expect(useEditorStore.getState().pipe).toEqual(beforeSnap.pipe);
            expect(useEditorStore.getState().layout).toEqual(beforeSnap.layout);
            useEditorStore.getState().redo();

            doc = {
              pipe: structuredClone(nextDoc.pipe),
              layout: structuredClone(nextDoc.layout),
            };
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
