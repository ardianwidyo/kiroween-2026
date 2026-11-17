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
const notAPipePath = path.resolve(__dirname, '../fixtures/not-a-pipe.txt');

test('US5: autosave reload restore, Export -> New confirm/cancel -> Import, refuse invalid file, fallback on corrupted localStorage', async ({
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
      body: JSON.stringify({ output: [], nodes: {} }),
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-top10')).toBeVisible();

  // Edit limit count to 25 and wait 600 ms for draft autosave
  await page.getByTestId('pipe-node-card-top10').click();
  const sidePanel = page.getByRole('complementary', { name: 'Node settings' });
  await sidePanel.getByLabel('Count').fill('25');
  await page.waitForTimeout(700);

  // Reload and verify draft is restored with "Restored draft from …"
  await page.reload();
  await expect(page.getByText(/Restored draft from/i)).toBeVisible();
  await page.getByTestId('pipe-node-card-top10').click();
  await expect(sidePanel.getByLabel('Count')).toHaveValue('25');

  // Export and capture download
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const download = await downloadPromise;
  const exportedPath = await download.path();
  expect(exportedPath).toBeTruthy();

  // Click New -> Cancel keeps work
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('pipe-node-card-top10')).toBeVisible();

  // Click New -> Confirm replaces work
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Start new' }).click();
  await expect(page.getByTestId('pipe-node-card-top10')).toHaveCount(0);

  // Import the downloaded file -> identical
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(exportedPath!);
  await expect(page.getByTestId('pipe-node-card-top10')).toBeVisible();
  await page.getByTestId('pipe-node-card-top10').click();
  await expect(sidePanel.getByLabel('Count')).toHaveValue('25');

  // Import not-a-pipe.txt -> reason shown and canvas unchanged
  await fileInput.setInputFiles(notAPipePath);
  await expect(page.getByTestId('canvas-toast')).toContainText(/Not a pipe file/i);
  await expect(page.getByTestId('pipe-node-card-top10')).toBeVisible();

  // Corrupt localStorage draft -> reload -> first example loaded with message
  await page.evaluate(() => {
    window.localStorage.setItem('phantom-pipes:draft:v1', '{corrupted json');
  });
  await page.reload();
  await expect(page.getByTestId('canvas-toast')).toContainText(/Not a pipe file/i);
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
});
