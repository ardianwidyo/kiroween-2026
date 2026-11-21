import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readJson = (relative: string): unknown =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, relative), 'utf8'));

const graveyardPipe = readJson(
  '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json',
);
const graveyardOk = readJson('../fixtures/run/graveyard-ok.json');
const published = readJson('../fixtures/publish/publish-201.json') as {
  id: string;
  manageKey: string;
  links: { page: string; json: string; rss: string };
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function mockApi(page: Page, publishDelayMs = 0): Promise<void> {
  await page.route('**/api/pipes', (route) =>
    route.fulfill(
      json({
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
    ),
  );
  await page.route('**/api/pipes/graveyard-shift-ai-news', (route) =>
    route.fulfill(json(graveyardPipe)),
  );
  await page.route('**/api/pipes/run', (route) => route.fulfill(json(graveyardOk)));
  await page.route('**/api/medium/status', (route) =>
    route.fulfill(
      json({
        available: false,
        reason: 'not_configured',
        provider: 'off',
        maxRequestLength: 500,
        examples: [],
      }),
    ),
  );
  await page.route('**/api/published', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, publishDelayMs));
    await route.fulfill(json(published, 201));
  });
}

test('US9: open an example, press Publish, and get three links in 3 actions or fewer', async ({
  page,
}) => {
  await mockApi(page, 500);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  const started = Date.now();
  await page.getByTestId('publish-open').click(); // action 1
  await page.getByTestId('publish-submit').click(); // action 2

  await expect(page.getByTestId('publish-status')).toHaveText('Publishing…');
  await expect(page.getByTestId('publish-link-page')).toHaveValue(published.links.page, {
    timeout: 10_000,
  });
  expect(Date.now() - started).toBeLessThan(10_000);
  await expect(page.getByTestId('publish-link-json')).toHaveValue(published.links.json);
  await expect(page.getByTestId('publish-link-rss')).toHaveValue(published.links.rss);
  await expect(page.getByTestId('publish-key')).toHaveValue(published.manageKey);
  await expect(page.getByTestId('publish-message')).toContainText('Keep this key.');
  await expect(page.getByTestId('publish-announcer')).toHaveText(
    'Published. Three links are ready.',
  );
});

test('US9: Copy puts the link on the clipboard and announces it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  await page.getByTestId('publish-open').click();
  await page.getByTestId('publish-submit').click();
  await expect(page.getByTestId('publish-link-rss')).toBeVisible();

  await page.getByTestId('publish-copy-rss').click();

  await expect(page.getByTestId('publish-announcer')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(published.links.rss);
});

test('US9: a published pipe keeps its mark after a reload, without the key in the draft', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await page.getByTestId('publish-open').click();
  await page.getByTestId('publish-submit').click();
  await expect(page.getByTestId('publish-key')).toBeVisible();

  // The draft autosave waits 500 ms after a change.
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('phantom-pipes:draft:v1')))
    .toContain(published.id);
  const draft = await page.evaluate(() => window.localStorage.getItem('phantom-pipes:draft:v1'));
  expect(draft).not.toContain(published.manageKey);
  const keys = await page.evaluate(() => window.localStorage.getItem('phantom-pipes:keys:v1'));
  expect(keys).toContain(published.manageKey);
});

test('US9: axe finds no violations on the open panel and after a publish', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  await page.getByTestId('publish-open').click();
  await expect(page.getByRole('dialog', { name: 'Publish' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByTestId('publish-submit').click();
  await expect(page.getByTestId('publish-key')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('US9 a11y: a keyboard-only publish, with the focus back on the Publish button after closing', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  await page.getByTestId('publish-open').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Publish' })).toBeVisible();
  await expect(page.getByTestId('publish-submit')).toBeFocused(); // the focus moved in

  await page.keyboard.press('Enter'); // Publish
  await expect(page.getByTestId('publish-key')).toBeVisible();

  // Tab through the three links, their Copy buttons and the key; Copy by keyboard.
  const stops: string[] = [];
  for (let i = 0; i < 9; i += 1) {
    await page.keyboard.press('Tab');
    stops.push(
      (await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) ?? '',
    );
  }
  expect(stops).toEqual(expect.arrayContaining(['publish-copy-page', 'publish-copy-json']));
  await page.getByTestId('publish-copy-rss').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('publish-announcer')).toHaveText('Copied');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Publish' })).toHaveCount(0);
  await expect(page.getByTestId('publish-open')).toBeFocused();
});

test('US9 a11y: focus is visible on the publish controls', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  await page.getByTestId('publish-open').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab'); // a keyboard move, so :focus-visible applies

  const outline = await page
    .getByTestId('publish-open')
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
});

test('US9 a11y: with reduced motion the panel still works and axe finds nothing', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  await page.getByTestId('publish-open').click();
  await page.getByTestId('publish-submit').click();

  await expect(page.getByTestId('publish-key')).toBeVisible();
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual(
    [],
  );
});
