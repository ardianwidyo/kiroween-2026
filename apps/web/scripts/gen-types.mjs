import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '../../../packages/pipe-schema/pipe.schema.json');
const outPath = path.resolve(__dirname, '../src/pipe/pipe.generated.ts');

const checkMode = process.argv.includes('--check');

const rawSchema = JSON.parse(await fs.readFile(schemaPath, 'utf8'));

const bannerComment = `/* eslint-disable */
/**
 * GENERATED, do not edit by hand.
 * Run \`npm run gen:types\` to regenerate from packages/pipe-schema/pipe.schema.json.
 */`;

const generated = await compile(rawSchema, 'Pipe', {
  bannerComment,
  additionalProperties: false,
  style: {
    semi: true,
    singleQuote: true,
  },
});

if (checkMode) {
  try {
    const existing = await fs.readFile(outPath, 'utf8');
    if (existing.replace(/\r\n/g, '\n') !== generated.replace(/\r\n/g, '\n')) {
      console.error('src/pipe/pipe.generated.ts is out of date. Run `npm run gen:types`.');
      process.exit(1);
    }
  } catch {
    console.error('src/pipe/pipe.generated.ts is missing. Run `npm run gen:types`.');
    process.exit(1);
  }
} else {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, generated, 'utf8');
}
