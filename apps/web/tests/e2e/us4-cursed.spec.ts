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
const graveyardHn404 = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/run/graveyard-hn-404.json'), 'utf8'),
);

test('US4: cursed node tombstone + Exorcise focus, 422 cycle problem selection, 429 cooldown countdown, 413 and network banners', async ({
  page,
}) => {
  let runMode: '404-node' | '422-cycle' | '429' | '413' | 'network' = '404-node';
  let runRequests = 0;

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
    runRequests += 1;
    if (runMode === '404-node') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(graveyardHn404),
      });
      return;
    }
    if (runMode === '422-cycle') {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'invalid_pipe', message: 'Invalid pipe' },
          issues: [
            {
              code: 'cycle',
              message: 'Nodes form a loop: merge -> ai -> merge',
              nodeId: 'merge',
            },
          ],
        }),
      });
      return;
    }
    if (runMode === '429') {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'rate_limited', message: 'Too many requests' },
        }),
      });
      return;
    }
    if (runMode === '413') {
      await route.fulfill({
        status: 413,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'too_large', message: 'Payload too large' },
        }),
      });
      return;
    }
    await route.abort('failed');
  });

  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  // 1. Run with graveyard-hn-404.json
  await page.getByRole('button', { name: /^Run/i }).click();

  await expect(page.getByTestId('tombstone-card-hn')).toBeVisible();
  await expect(page.getByTestId('tombstone-card-hn')).toContainText(
    "Source 'Hacker News' returned 404 Not Found",
  );
  await expect(page.getByTestId('pipe-node-card-merge')).toContainText('1 cursed upstream');
  await expect(
    page.getByRole('region', { name: 'Output' }).locator('[data-testid="output-item"]'),
  ).toHaveCount(1);

  // 2. Press Exorcise -> URL input focused and hint visible
  await page.getByTestId('tombstone-card-hn').getByRole('button', { name: 'Exorcise' }).click();

  const sidePanel = page.getByRole('complementary', { name: 'Node settings' });
  await expect(sidePanel.getByLabel('Url')).toBeFocused();
  await expect(sidePanel).toContainText('Check that the URL is spelled right and still exists.');

  // 3. 422 invalid_pipe with cycle issue
  runMode = '422-cycle';
  await page.getByRole('button', { name: /^Run/i }).click();
  const problemsRegion = page.getByRole('region', { name: 'Problems' });
  const cycleBtn = problemsRegion.getByRole('button', {
    name: /Nodes form a loop: merge -> ai -> merge/i,
  });
  await expect(cycleBtn).toBeVisible();
  await cycleBtn.click();
  await expect(sidePanel).toContainText('Gather the spirits');

  // 4. 413 too_large
  runMode = '413';
  await page.getByRole('button', { name: /^Run/i }).click();
  await expect(page.getByTestId('service-banner')).toContainText(
    'This pipe is too heavy to summon — remove some nodes',
  );

  // 5. Network failure (with live preview off so it doesn't auto-retry before 429 check)
  await page.getByRole('checkbox', { name: 'Live preview' }).uncheck();
  runMode = 'network';
  await page.getByRole('button', { name: /^Run/i }).click();
  await expect(page.getByTestId('service-banner')).toContainText(
    "Can't reach the other side — check your connection",
  );

  // 6. 429 rate_limited: "Too many summonings" with countdown, Run disabled, canvas unchanged
  runMode = '429';
  await page.getByRole('button', { name: /^Run/i }).click();
  await expect(page.getByTestId('service-banner')).toContainText(/Too many summonings/i);
  await expect(page.getByRole('button', { name: /^Run/i })).toBeDisabled();
  const countAt429 = runRequests;
  await page.waitForTimeout(1000);
  expect(runRequests).toBe(countAt429);
});
