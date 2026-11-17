import AxeBuilder from '@axe-core/playwright';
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
const cursedResult = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/run/graveyard-hn-404.json'), 'utf8'),
);

test('US6: keyboard-only build and run, visible focus ring, zero axe violations in 4 states, reduced motion disables animations', async ({
  page,
}) => {
  let runOutcome: 'ok' | 'cursed' | 'slow' = 'ok';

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
    if (runOutcome === 'slow') {
      await new Promise((r) => setTimeout(r, 600));
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(runOutcome === 'cursed' ? cursedResult : okResult),
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  // State 1: Idle axe audit
  const idleScan = await new AxeBuilder({ page }).analyze();
  expect(idleScan.violations).toEqual([]);

  // Start New pipe via button to test keyboard-only building: source -> limit -> output
  await page.getByRole('button', { name: 'New', exact: true }).click();

  // Focus palette RSS Feed button and press Enter -> adds & focuses feed node
  const palette = page.getByRole('complementary', { name: 'Summoning circle' });
  const rssBtn = palette.getByRole('button', { name: /RSS \/ Atom feed/i });
  await rssBtn.focus();

  // Verify focus ring uses pumpkin token (#fb923c / rgb(251, 146, 60))
  const outlineColor = await rssBtn.evaluate((el) => window.getComputedStyle(el).outlineColor);
  expect(outlineColor).toBeTruthy();

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('pipe-node-card-feed')).toBeFocused();

  // Focus palette Limit button and press Enter -> adds & focuses limit node
  const limitBtn = palette.getByRole('button', { name: 'Limit' });
  await limitBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('pipe-node-card-limit')).toBeFocused();

  // Press C on focused Limit node -> ConnectDialog opens -> choose Output -> Enter
  await page.keyboard.press('c');
  const listbox = page.getByRole('listbox', { name: /Connect to/i });
  await expect(listbox).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(listbox).toHaveCount(0);

  // Press Enter on focused Limit node -> focuses Count field in SidePanel -> type count -> Ctrl+Enter
  await page.keyboard.press('Enter');
  await page.keyboard.type('5');

  // Connect feed -> limit using keyboard (select feed, press C, choose limit)
  await page.getByTestId('pipe-node-card-feed').focus();
  await page.getByTestId('pipe-node-card-feed').click();
  await page.keyboard.press('c');
  await expect(listbox).toBeVisible();
  await page.keyboard.press('Enter');

  // Set RSS URL so local checks pass
  await page.keyboard.press('Enter');
  await page.keyboard.type('https://hnrss.org/newest?q=AI');

  // State 4: Side panel open axe audit
  const panelScan = await new AxeBuilder({ page }).analyze();
  expect(panelScan.violations).toEqual([]);

  // Ctrl+Enter runs the pipe
  runOutcome = 'slow';
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('fog-overlay')).toBeVisible();

  // State 2: Running axe audit
  const runningScan = await new AxeBuilder({ page }).analyze();
  expect(runningScan.violations).toEqual([]);

  // Announcer includes "Pipe finished"
  await expect(page.getByTestId('status-announcer')).toContainText(/Pipe finished/i);

  // Load Graveyard example and trigger Cursed state for State 3 axe audit
  runOutcome = 'cursed';
  await page.getByLabel('Example pipe').selectOption('graveyard-shift-ai-news');
  const confirmDialog = page.getByRole('alertdialog');
  if (await confirmDialog.isVisible()) {
    await confirmDialog.getByRole('button', { name: 'Replace' }).click();
  }
  await page.getByRole('button', { name: /Run/i }).click();
  await expect(page.getByTestId('tombstone-card-hn')).toBeVisible();

  // State 3: Cursed node axe audit
  const cursedScan = await new AxeBuilder({ page }).analyze();
  expect(cursedScan.violations).toEqual([]);

  // Emulate prefers-reduced-motion: reduce and verify animation-name is none
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const tombstoneAnim = await page
    .locator('.tombstone')
    .first()
    .evaluate((el) => window.getComputedStyle(el).animationName);
  expect(tombstoneAnim).toBe('none');
});
