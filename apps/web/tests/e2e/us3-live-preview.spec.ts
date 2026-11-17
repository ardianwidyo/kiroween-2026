import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const graveyardPipe = JSON.parse(
  fs.readFileSync(
    path.resolve(
      __dirname,
      '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json',
    ),
    'utf8',
  ),
);
const graveyardOk = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/run/graveyard-ok.json'), 'utf8'),
);

test('US3: burst typing makes 1 live preview run, invalid limit prevents run and lists problem, toggling off live preview stops auto-runs', async ({
  page,
}) => {
  let runCallCount = 0;

  await page.route('**/api/pipes', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        pipes: [
          {
            id: 'graveyard-shift-ai-news',
            name: 'Graveyard Shift AI News',
            description: 'Whispers of AI.',
            example: true,
            nodeCount: 8,
          },
        ],
      }),
    });
  });

  await page.route('**/api/pipes/graveyard-shift-ai-news', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(graveyardPipe),
    });
  });

  await page.route('**/api/pipes/run', async (route) => {
    runCallCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(graveyardOk),
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-ai')).toBeVisible();

  // Wait for any initial load settle
  runCallCount = 0;

  // Select filter node and type "AI" one key at a time
  await page.getByTestId('pipe-node-card-ai').click();
  const sidePanel = page.getByRole('complementary', { name: 'Node settings' });
  const valInput = sidePanel.getByLabel('Value');
  await valInput.fill('');
  await valInput.pressSequentially('AI', { delay: 50 });

  // Wait for debounce + spacing to complete
  await expect.poll(() => runCallCount, { timeout: 5000 }).toBe(1);
  await expect(
    page.getByRole('group', {
      name: 'Mentions AI — Filter, alive, 12 items',
    }),
  ).toBeVisible();

  // Set limit to -1; check no request is made, previews are dimmed, and Problems region lists the issue
  const beforeInvalidCount = runCallCount;
  await page.getByTestId('pipe-node-card-top10').click();
  await sidePanel.getByLabel('Count').fill('-1');

  const problemsRegion = page.getByRole('region', { name: 'Problems' });
  await expect(problemsRegion).toContainText(/top10/i);
  await expect(sidePanel).toContainText('Out of date');

  await page.waitForTimeout(1200);
  expect(runCallCount).toBe(beforeInvalidCount);

  // Turn off live preview, fix limit to 8, and check that no request is made until Run is pressed
  await page.getByRole('checkbox', { name: 'Live preview' }).uncheck();
  await sidePanel.getByLabel('Count').fill('8');
  await page.waitForTimeout(1200);
  expect(runCallCount).toBe(beforeInvalidCount);

  await page.getByRole('button', { name: /^Run/i }).click();
  await expect.poll(() => runCallCount).toBe(beforeInvalidCount + 1);
});
