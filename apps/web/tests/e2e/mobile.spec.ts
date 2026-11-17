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
const okResult = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/run/graveyard-ok.json'), 'utf8'),
);

test('mobile view-only mode (390x844, T080): hides palette and side panel, keeps example picker, Run, and bottom sheet output', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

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
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(okResult),
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  // Palette and SidePanel are not rendered below 768 px
  await expect(page.getByRole('complementary', { name: 'Summoning circle' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Node settings' })).toHaveCount(0);

  // Picker and Run still work
  await expect(page.getByLabel('Example pipe')).toBeVisible();
  await page.getByRole('button', { name: /Run/i }).click();

  // Output region renders as a bottom sheet with items
  const outputRegion = page.getByTestId('output-region');
  await expect(outputRegion).toBeVisible();
  await expect(outputRegion).toContainText('2 items');
});
