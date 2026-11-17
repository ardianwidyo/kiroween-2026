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

test('US1: open example pipe, press Run, see per-node status, glowing edges, output, and preview in <= 3 clicks', async ({
  page,
}) => {
  await page.route('**/api/pipes', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        pipes: [
          {
            id: 'graveyard-shift-ai-news',
            name: 'Graveyard Shift AI News',
            description: 'Whispers of AI from the night-shift tech crypts.',
            example: true,
            nodeCount: 8,
          },
          {
            id: 'restless-earth-ledger',
            name: 'Restless Earth Ledger',
            description: 'Seismic omens.',
            example: true,
            nodeCount: 6,
          },
          {
            id: 'tremors-from-below',
            name: 'Tremors from Below',
            description: 'Strongest quakes.',
            example: true,
            nodeCount: 5,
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
    await new Promise((r) => setTimeout(r, 250));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(graveyardOk),
    });
  });

  await page.goto('/');

  // Picker lists 3 examples
  const picker = page.getByRole('combobox', { name: /example pipe/i });
  await expect(picker).toBeVisible();
  await expect(picker.locator('option')).toHaveCount(3);

  // Canvas shows 8 nodes
  const canvas = page.getByRole('application', { name: 'Pipe canvas' });
  await expect(canvas.locator('[data-testid^="pipe-node-card-"]')).toHaveCount(8);

  // Click 1: Press Run
  const runButton = page.getByRole('button', { name: /^Run/i });
  await runButton.click();

  // Fog is visible while pending
  await expect(page.getByTestId('fog-overlay')).toBeVisible();

  // After run completes, badges and counts appear, edges have .ectoplasm-edge, Output lists <= 10 items
  await expect(
    page.getByRole('group', {
      name: 'Hacker News — RSS / Atom feed, alive, 20 items',
    }),
  ).toBeVisible();

  const glowingEdges = page.locator('.ectoplasm-edge');
  expect(await glowingEdges.count()).toBeGreaterThan(0);

  const outputRegion = page.getByRole('region', { name: 'Output' });
  const outputItems = outputRegion.locator('[data-testid="output-item"]');
  const itemCount = await outputItems.count();
  expect(itemCount).toBeGreaterThan(0);
  expect(itemCount).toBeLessThanOrEqual(10);

  // Click 2: Select a node and check that its preview lists <= 5 items
  await page
    .getByRole('group', {
      name: 'Hacker News — RSS / Atom feed, alive, 20 items',
    })
    .click();

  const sidePanel = page.getByRole('complementary', { name: 'Node settings' });
  await expect(sidePanel).toContainText('Hacker News');
  const previewItems = sidePanel.locator('[data-testid="preview-item"]');
  const previewCount = await previewItems.count();
  expect(previewCount).toBeGreaterThan(0);
  expect(previewCount).toBeLessThanOrEqual(5);
});
