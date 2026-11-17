import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runLocalChecks } from '../../src/pipe/checks';
import { isRunResult } from '../../src/run/guards';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiUrl = process.env['PHANTOM_API_URL'];

const fixturesDir = path.resolve(__dirname, '../fixtures/pipes');
const examplesDir = path.resolve(__dirname, '../../../../packages/pipe-schema/examples');

function toProblemSet(
  issues: readonly { readonly code: string; readonly nodeId?: string }[],
): string[] {
  return Array.from(new Set(issues.map((i) => `${i.code}:${i.nodeId ?? ''}`))).sort();
}

describe.skipIf(!apiUrl)(
  'Parity contract: runLocalChecks vs POST /api/pipes/validate (T081)',
  () => {
    const fixtureFiles = fs
      .readdirSync(fixturesDir)
      .filter((f) => f.endsWith('.json') && f !== 'fifty-nodes.json');
    const exampleFiles = fs.readdirSync(examplesDir).filter((f) => f.endsWith('.json'));

    for (const file of fixtureFiles) {
      it(`matches validation issues for fixture ${file}`, async () => {
        const raw = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), 'utf8'));
        const localSet = toProblemSet(runLocalChecks(raw));

        const res = await fetch(`${apiUrl}/api/pipes/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(raw),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          valid: boolean;
          issues: { code: string; nodeId?: string }[];
        };
        const serverSet = toProblemSet(body.issues);

        if (file === 'regex-lookaround.json') {
          expect(localSet).toEqual([]);
          expect(serverSet).toEqual(['invalid_regex:flt']);
        } else {
          expect(localSet).toEqual(serverSet);
        }
      });
    }

    for (const file of exampleFiles) {
      it(`validates example ${file} with zero issues on both client and server`, async () => {
        const raw = JSON.parse(fs.readFileSync(path.join(examplesDir, file), 'utf8'));
        expect(runLocalChecks(raw)).toEqual([]);

        const res = await fetch(`${apiUrl}/api/pipes/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(raw),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          valid: boolean;
          issues: { code: string; nodeId?: string }[];
        };
        expect(body.valid).toBe(true);
        expect(body.issues).toEqual([]);
      });
    }

    it('runs an example against POST /api/pipes/run and passes isRunResult', async () => {
      const graveyard = JSON.parse(
        fs.readFileSync(path.join(examplesDir, 'graveyard-shift-ai-news.json'), 'utf8'),
      );
      const res = await fetch(`${apiUrl}/api/pipes/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipe: graveyard }),
      });
      expect(res.status).toBe(200);
      const body: unknown = await res.json();
      expect(isRunResult(body)).toBe(true);
    }, 20000);
  },
);
