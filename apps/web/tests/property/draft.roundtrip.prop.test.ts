import { describe, expect, it } from 'vitest';
import { fc } from './fc.config';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import restless from '../../../../packages/pipe-schema/examples/restless-earth-ledger.json';
import tremors from '../../../../packages/pipe-schema/examples/tremors-from-below.json';
import { createEmptyPipe, type EditorDoc } from '../../src/editor/store';
import { autoLayout } from '../../src/editor/layout';
import { NODE_TYPES } from '../../src/pipe/catalog';
import { validatePipe, type NodeType, type Pipe } from '../../src/pipe/schema';
import { addNode, moveNode, relabel } from '../../src/editor/ops';
import { parse, serialize } from '../../src/editor/draft';

describe('property: draft serialize/parse round-trip (SC-006)', () => {
  const seeds: Pipe[] = [
    createEmptyPipe(),
    graveyard as unknown as Pipe,
    restless as unknown as Pipe,
    tremors as unknown as Pipe,
  ];

  it('round-trips {pipe, layout} through parse(serialize(doc)) for any schema-valid editor doc', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...seeds),
        fc.array(
          fc.record({
            nodeType: fc.constantFrom(...NODE_TYPES.filter((t) => !t.startsWith('source.'))),
            x: fc.integer({ min: -500, max: 1500 }),
            y: fc.integer({ min: -500, max: 1500 }),
            label: fc.string({ minLength: 1, maxLength: 40 }),
          }),
          { minLength: 0, maxLength: 8 },
        ),
        (seed, edits) => {
          const initialPipe = structuredClone(seed);
          let doc: EditorDoc = {
            pipe: initialPipe,
            layout: autoLayout(initialPipe),
          };

          for (const edit of edits) {
            const added = addNode(doc, edit.nodeType as NodeType, {
              x: edit.x,
              y: edit.y,
            });
            if (added.ok) {
              doc = added.value;
              if (added.addedNodeId) {
                const relabeled = relabel(doc, added.addedNodeId, edit.label);
                if (relabeled.ok) doc = relabeled.value;
                const moved = moveNode(doc, added.addedNodeId, {
                  x: edit.x,
                  y: edit.y,
                });
                if (moved.ok) doc = moved.value;
              }
            }
          }

          expect(validatePipe(doc.pipe)).toEqual([]);

          const raw = serialize({
            pipe: doc.pipe,
            layout: doc.layout,
            settings: { livePreview: true },
          });
          const parsed = parse(raw);
          expect(parsed.ok).toBe(true);
          if (parsed.ok) {
            expect(parsed.value.pipe).toEqual(doc.pipe);
            expect(parsed.value.layout).toEqual(doc.layout);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
