import { describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import restless from '../../../../packages/pipe-schema/examples/restless-earth-ledger.json';
import tremors from '../../../../packages/pipe-schema/examples/tremors-from-below.json';
import cyclePipe from '../../tests/fixtures/pipes/cycle.json';
import selfLoopPipe from '../../tests/fixtures/pipes/self-loop.json';
import duplicateNodePipe from '../../tests/fixtures/pipes/duplicate-node.json';
import unknownNodePipe from '../../tests/fixtures/pipes/unknown-node.json';
import duplicateEdgePipe from '../../tests/fixtures/pipes/duplicate-edge.json';
import mergeOneInputPipe from '../../tests/fixtures/pipes/merge-one-input.json';
import twoOutputsPipe from '../../tests/fixtures/pipes/two-outputs.json';
import noOutputPipe from '../../tests/fixtures/pipes/no-output.json';
import elevenSourcesPipe from '../../tests/fixtures/pipes/eleven-sources.json';
import dateFromAfterToPipe from '../../tests/fixtures/pipes/date-from-after-to.json';
import dateMalformedPipe from '../../tests/fixtures/pipes/date-malformed.json';
import badSchemaLimitPipe from '../../tests/fixtures/pipes/bad-schema-limit.json';
import regexLookaroundPipe from '../../tests/fixtures/pipes/regex-lookaround.json';
import { runLocalChecks } from './checks';

function codeNodeSet(doc: unknown): string[] {
  return runLocalChecks(doc)
    .map((p) => `${p.code}:${p.nodeId ?? ''}`)
    .sort();
}

describe('local checks', () => {
  it('yields no issues for the 3 example pipes', () => {
    expect(runLocalChecks(graveyard)).toEqual([]);
    expect(runLocalChecks(restless)).toEqual([]);
    expect(runLocalChecks(tremors)).toEqual([]);
  });

  it('yields no local issue for regex-lookaround.json (research R5)', () => {
    expect(runLocalChecks(regexLookaroundPipe)).toEqual([]);
  });

  it('matches the expected {code, nodeId} set for each broken pipe fixture', () => {
    expect(codeNodeSet(cyclePipe)).toEqual(['cycle:m']);
    expect(codeNodeSet(selfLoopPipe)).toEqual(['arity:m', 'self_loop:m']);
    expect(codeNodeSet(duplicateNodePipe)).toEqual(['duplicate_node:src']);
    expect(codeNodeSet(unknownNodePipe)).toEqual(['unknown_node:ghost']);
    expect(codeNodeSet(duplicateEdgePipe)).toEqual(['duplicate_edge:']);
    expect(codeNodeSet(mergeOneInputPipe)).toEqual(['arity:m']);
    expect(codeNodeSet(twoOutputsPipe)).toEqual(['output_count:']);
    expect(codeNodeSet(noOutputPipe)).toEqual(['output_count:']);
    expect(codeNodeSet(elevenSourcesPipe)).toEqual(['too_many_sources:']);
    expect(codeNodeSet(dateFromAfterToPipe)).toEqual(['invalid_date:flt']);
    expect(codeNodeSet(dateMalformedPipe)).toEqual(['invalid_date:flt']);
    expect(codeNodeSet(badSchemaLimitPipe)).toEqual(['schema:lim']);
  });

  it('flags serialized pipes larger than 256 KB with too_large', () => {
    const huge = {
      ...graveyard,
      description: 'x'.repeat(270_000),
    };
    const issues = runLocalChecks(huge);
    expect(issues.some((i) => i.code === 'too_large')).toBe(true);
  });
});
