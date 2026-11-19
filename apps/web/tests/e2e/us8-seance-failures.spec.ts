import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readFixture = (name: string): unknown =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../fixtures/medium/${name}`), 'utf8'));

const status = readFixture('status-available.json');
const failed = readFixture('summon-failed.json');

const REQUEST = 'Merge tech news from Hacker News and arXiv AI, newest first, top 10.';
const FAILED_TEXT =
  'The spirits could not agree on a pipe. Try naming the feeds and steps more plainly.';

const json = (body: unknown, httpStatus = 200) => ({
  status: httpStatus,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function mockBase(page: Page): Promise<void> {
  await page.route('**/api/pipes', (route) => route.fulfill(json({ pipes: [] })));
  await page.route('**/api/medium/status', (route) => route.fulfill(json(status)));
}

test('US2: a summon that fails the checks twice shows a friendly message and keeps everything', async ({
  page,
}) => {
  await mockBase(page);
  await page.route('**/api/medium/summon', (route) => route.fulfill(json(failed)));
  await page.goto('/');
  const pipeName = await page.getByLabel('Pipe name').inputValue();

  await page.getByTestId('seance-input').fill(REQUEST);
  await page.getByTestId('seance-summon').click();

  await expect(page.getByTestId('seance-message')).toContainText(FAILED_TEXT);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByTestId('seance-input')).toHaveValue(REQUEST);
  await expect(page.getByLabel('Pipe name')).toHaveValue(pipeName);
  await expect(page.getByTestId('pipe-node-card-out')).toBeVisible();
  await expect(page.getByTestId('pipe-node-card-hn')).toHaveCount(0);
});

test('US2: Try again asks again with the same request', async ({ page }) => {
  await mockBase(page);
  const bodies: unknown[] = [];
  await page.route('**/api/medium/summon', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill(json(failed));
  });
  await page.goto('/');
  await page.getByTestId('seance-input').fill(REQUEST);
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('seance-message')).toContainText(FAILED_TEXT);

  await page.getByRole('button', { name: 'Try again' }).click();

  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual(bodies[0]);
});

const unavailable = (reason: string) => ({
  ...(status as Record<string, unknown>),
  available: false,
  reason,
});
const savedAnswer = readFixture('summon-saved.json');
const readExample = (name: string) =>
  JSON.parse(
    fs.readFileSync(
      path.resolve(__dirname, `../../../../packages/pipe-schema/examples/${name}.json`),
      'utf8',
    ),
  ) as { id: string; name: string; description: string; nodes: unknown[] };
const EXAMPLE_PIPES = [readExample('graveyard-shift-ai-news'), readExample('tremors-from-below')];
const exampleText = (status as { examples: { id: string; request: string }[] }).examples[0]!;

test('US5: with the medium away, typed requests are blocked and the example still summons', async ({
  page,
}) => {
  await page.route('**/api/pipes', (route) =>
    route.fulfill(
      json({
        pipes: EXAMPLE_PIPES.map((pipe) => ({
          id: pipe.id,
          name: pipe.name,
          description: pipe.description,
          example: true,
          nodeCount: pipe.nodes.length,
        })),
      }),
    ),
  );
  for (const pipe of EXAMPLE_PIPES) {
    await page.route(`**/api/pipes/${pipe.id}`, (route) => route.fulfill(json(pipe)));
  }
  await page.route('**/api/medium/status', (route) =>
    route.fulfill(json(unavailable('not_configured'))),
  );
  let summonCalls = 0;
  await page.route('**/api/medium/summon', async (route) => {
    summonCalls += 1;
    await route.fulfill(json(savedAnswer));
  });
  await page.goto('/');

  await expect(page.getByTestId('seance-unavailable')).toHaveText(
    'The medium is away tonight. The example séances still work.',
  );
  await page.getByTestId('seance-input').fill('something of my own');
  await expect(page.getByTestId('seance-summon')).toBeDisabled();

  // The palette and the example picker keep working while the medium is away.
  const palette = page.getByLabel('Summoning circle');
  await expect(palette).toBeVisible();
  await expect(palette.getByRole('button').first()).toBeEnabled();
  await expect(palette.getByRole('button', { name: /RSS/ })).toBeVisible();
  await page.getByLabel('Example pipe').selectOption('tremors-from-below');
  await expect(page.getByLabel('Pipe name')).toHaveValue('Tremors from Below');

  await page.getByTestId(`seance-example-${exampleText.id}`).click();
  await expect(page.getByTestId('seance-summon')).toBeEnabled();
  await page.getByTestId('seance-summon').click();

  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect(page.getByTestId('seance-caption')).toContainText('Saved answer');
  expect(summonCalls).toBe(1);

  // The rest of the editor keeps working.
  await expect(page.getByRole('button', { name: 'New', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: /run/i }).first()).toBeVisible();
});

test('US5: an unreachable medium and a resting one each say so, and point at the examples', async ({
  page,
}) => {
  await page.route('**/api/pipes', (route) => route.fulfill(json({ pipes: [] })));
  await page.route('**/api/medium/status', (route) =>
    route.fulfill(json(unavailable('unreachable'))),
  );
  await page.goto('/');
  await expect(page.getByTestId('seance-unavailable')).toHaveText(
    'The medium lost its way to the other side. The example séances still work.',
  );

  await page.unroute('**/api/medium/status');
  await page.route('**/api/medium/status', (route) => route.fulfill(json(unavailable('resting'))));
  await page.reload();
  await expect(page.getByTestId('seance-unavailable')).toHaveText(
    'The medium is resting until tomorrow. The example séances still work.',
  );
});

test('US5: rate limited shows a countdown and re-enables Summon afterwards', async ({ page }) => {
  await mockBase(page);
  await page.route('**/api/medium/summon', (route) =>
    route.fulfill(
      json({ error: { code: 'rate_limited', message: 'x' }, retryAfterSeconds: 3 }, 429),
    ),
  );
  await page.goto('/');
  await page.getByTestId('seance-input').fill(REQUEST);
  await page.getByTestId('seance-summon').click();

  await expect(page.getByTestId('seance-message')).toContainText(
    /Too many séances\. Try again in \d seconds\./,
  );
  await expect(page.getByTestId('seance-summon')).toBeDisabled();

  await expect(page.getByTestId('seance-summon')).toBeEnabled({ timeout: 8000 });
});

test('US5: a timeout and a lost connection each get a plain message and leave the canvas alone', async ({
  page,
}) => {
  await mockBase(page);
  await page.goto('/');
  await page.getByTestId('seance-input').fill(REQUEST);

  await page.route('**/api/medium/summon', (route) =>
    route.fulfill(json({ error: { code: 'medium_timeout', message: 'x' } }, 504)),
  );
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('seance-message')).toContainText(
    'The medium fell silent. Try again.',
  );

  await page.unroute('**/api/medium/summon');
  await page.route('**/api/medium/summon', (route) => route.abort('failed'));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('seance-message')).toContainText('The service cannot be reached.');

  await expect(page.getByTestId('pipe-node-card-out')).toBeVisible();
  await expect(page.getByTestId('seance-input')).toHaveValue(REQUEST);
});

test('US5: Cancel ends the summon and a late answer is ignored', async ({ page }) => {
  await mockBase(page);
  await page.route('**/api/medium/summon', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill(json(savedAnswer)).catch(() => undefined);
  });
  await page.goto('/');
  await page.getByTestId('seance-input').fill(REQUEST);
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('seance-status')).toBeVisible();

  await page.getByTestId('seance-cancel').click();

  await expect(page.getByTestId('seance-announcer')).toHaveText('Séance cancelled.');
  await expect(page.getByTestId('seance-status')).toHaveCount(0);
  await expect(page.getByTestId('seance-input')).toBeEnabled();
  await page.waitForTimeout(1800);
  await expect(page.getByTestId('pipe-node-card-hn')).toHaveCount(0);
  await expect(page.getByTestId('seance-caption')).toHaveCount(0);
});
