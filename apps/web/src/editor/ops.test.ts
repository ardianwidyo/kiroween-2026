import { describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { createEmptyPipe, type EditorDoc } from './store';
import { autoLayout } from './layout';
import type { Pipe } from '../pipe/schema';
import {
  addEdge,
  addNode,
  canConnect,
  duplicateNode,
  moveNode,
  relabel,
  removeEdge,
  removeNode,
  renameNode,
  reorderMergeInputs,
  tidyLayout,
  uniqueId,
  updateConfig,
} from './ops';

function emptyDoc(): EditorDoc {
  const pipe = createEmptyPipe();
  return { pipe, layout: autoLayout(pipe) };
}

function graveyardDoc(): EditorDoc {
  const pipe = structuredClone(graveyard) as unknown as Pipe;
  return { pipe, layout: autoLayout(pipe) };
}

describe('editor ops', () => {
  it('generates unique ids (filter, filter-2, filter-3) and refuses at 50 nodes or a second output', () => {
    expect(uniqueId('filter', new Set())).toBe('filter');
    expect(uniqueId('filter', new Set(['filter']))).toBe('filter-2');
    expect(uniqueId('source.feed', new Set())).toBe('feed');
    expect(uniqueId('source.feed', new Set(['feed']))).toBe('feed-2');

    let doc = emptyDoc();
    const r1 = addNode(doc, 'filter', { x: 100, y: 100 });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    doc = r1.value;
    expect(doc.pipe.nodes.some((n) => n.id === 'filter')).toBe(true);

    const r2 = addNode(doc, 'filter', { x: 200, y: 100 });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    doc = r2.value;
    expect(doc.pipe.nodes.some((n) => n.id === 'filter-2')).toBe(true);

    // Refuse second output
    const rOut = addNode(doc, 'output');
    expect(rOut.ok).toBe(false);

    // Fill up to 50 nodes and verify 51st is refused
    let fullDoc = doc;
    while (fullDoc.pipe.nodes.length < 50) {
      const next = addNode(fullDoc, 'limit');
      expect(next.ok).toBe(true);
      if (next.ok) fullDoc = next.value;
    }
    const over50 = addNode(fullDoc, 'limit');
    expect(over50.ok).toBe(false);
  });

  it('removes a node along with its edges and layout entry, and refuses for the only output', () => {
    const doc = graveyardDoc();
    const rOut = removeNode(doc, 'out');
    expect(rOut.ok).toBe(false);

    const rMerge = removeNode(doc, 'merge');
    expect(rMerge.ok).toBe(true);
    if (!rMerge.ok) return;
    expect(rMerge.value.pipe.nodes.some((n) => n.id === 'merge')).toBe(false);
    expect(rMerge.value.pipe.edges.some((e) => e.from === 'merge' || e.to === 'merge')).toBe(false);
    expect(rMerge.value.layout['merge']).toBeUndefined();
  });

  it('checks id pattern on renameNode and refuses an id already in use', () => {
    const doc = graveyardDoc();
    expect(renameNode(doc, 'hn', '123bad').ok).toBe(false);
    expect(renameNode(doc, 'hn', 'arxiv').ok).toBe(false);

    const ok = renameNode(doc, 'hn', 'hacker_news');
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.value.pipe.nodes.some((n) => n.id === 'hacker_news')).toBe(true);
    expect(ok.value.pipe.edges.some((e) => e.from === 'hacker_news' && e.to === 'merge')).toBe(
      true,
    );
    expect(ok.value.layout['hacker_news']).toBeDefined();
    expect(ok.value.layout['hn']).toBeUndefined();
  });

  it('refuses relabel over 60 characters and supports duplicateNode, updateConfig, moveNode, tidyLayout, removeEdge', () => {
    const doc = graveyardDoc();
    expect(relabel(doc, 'hn', 'x'.repeat(61)).ok).toBe(false);

    const rLabel = relabel(doc, 'hn', 'My Feed');
    expect(rLabel.ok).toBe(true);
    if (rLabel.ok) {
      expect(rLabel.value.pipe.nodes.find((n) => n.id === 'hn')?.label).toBe('My Feed');
    }

    const rDup = duplicateNode(doc, 'top10');
    expect(rDup.ok).toBe(true);
    if (rDup.ok) {
      expect(rDup.value.pipe.nodes.some((n) => n.id === 'limit')).toBe(true);
    }

    const rCfg = updateConfig(doc, 'top10', { count: 25 });
    expect(rCfg.ok).toBe(true);
    if (rCfg.ok) {
      expect(rCfg.value.pipe.nodes.find((n) => n.id === 'top10')?.config).toEqual({
        count: 25,
      });
    }

    const rMove = moveNode(doc, 'hn', { x: 42, y: 84 });
    expect(rMove.ok).toBe(true);
    if (rMove.ok) {
      expect(rMove.value.layout['hn']).toEqual({ x: 42, y: 84 });
    }

    const rTidy = tidyLayout(doc);
    expect(rTidy.ok).toBe(true);

    const rRemEdge = removeEdge(doc, 'hn', 'merge');
    expect(rRemEdge.ok).toBe(true);
  });

  it('reorders merge inputs and refuses non-permutations', () => {
    const doc = graveyardDoc();
    expect(reorderMergeInputs(doc, 'merge', ['arxiv']).ok).toBe(false);
    expect(reorderMergeInputs(doc, 'merge', ['arxiv', 'unknown']).ok).toBe(false);

    const ok = reorderMergeInputs(doc, 'merge', ['arxiv', 'hn']);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const mergeInputs = ok.value.pipe.edges.filter((e) => e.to === 'merge').map((e) => e.from);
    expect(mergeInputs).toEqual(['arxiv', 'hn']);
  });

  it('validates canConnect with exact messages and refuses at 100 edges', () => {
    const doc = graveyardDoc();

    expect(canConnect(doc, 'hn', 'hn')).toEqual({
      ok: false,
      reason: 'self',
      message: "A node can't feed itself",
    });

    expect(canConnect(doc, 'out', 'merge')).toEqual({
      ok: false,
      reason: 'from_output',
      message: 'The output is the end of the pipe',
    });

    expect(canConnect(doc, 'top10', 'hn')).toEqual({
      ok: false,
      reason: 'to_source',
      message: "Sources don't take inputs",
    });

    expect(canConnect(doc, 'hn', 'ai')).toEqual({
      ok: false,
      reason: 'input_full',
      message: 'Mentions AI takes only one input — remove its current connection first',
    });

    expect(canConnect(doc, 'hn', 'merge')).toEqual({
      ok: false,
      reason: 'duplicate',
      message: 'Those nodes are already connected',
    });

    // Remove ai->unique edge so unique has 0 inputs, then try top10 -> ai (cycle through ai->...->top10, if ai had space)
    // With merge taking multiple inputs, top10 -> merge creates a cycle merge -> ai -> unique -> newest -> top10 -> merge!
    expect(canConnect(doc, 'top10', 'merge')).toEqual({
      ok: false,
      reason: 'cycle',
      message: 'That would make the spirits loop forever',
    });

    // 100 edges cap check
    const manyEdgesDoc: EditorDoc = {
      pipe: {
        ...doc.pipe,
        edges: Array.from({ length: 100 }, (_, i) => ({
          from: `s${i}`,
          to: 'merge',
        })),
      },
      layout: doc.layout,
    };
    const rAdd101 = addEdge(manyEdgesDoc, 'hn', 'merge');
    expect(rAdd101.ok).toBe(false);
  });
});
