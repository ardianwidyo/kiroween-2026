import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readFixture = (relative: string): unknown =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, relative), 'utf8'));

const status = readFixture('../fixtures/medium/status-available.json');
const summoned = readFixture('../fixtures/medium/summon-pipe.json') as { name: string };
const runResult = readFixture('../fixtures/run/graveyard-ok.json');

const DEMO =
  'Merge tech news from Hacker News and arXiv AI, keep only items mentioning AI, remove duplicates, newest first, top 10.';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function mockApi(page: Page): Promise<void> {
  await page.route('**/api/pipes', (route) => route.fulfill(json({ pipes: [] })));
  await page.route('**/api/medium/status', (route) => route.fulfill(json(status)));
  await page.route('**/api/medium/summon', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill(json(summoned));
  });
  await page.route('**/api/pipes/run', (route) => route.fulfill(json(runResult)));
}

test('US1: type the demo request, summon, and see a pipe with previews and catalog tags', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');

  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();

  await expect(page.getByTestId('seance-status')).toHaveText('Summoning…');
  await expect(page.getByTestId('seance-input')).toBeDisabled();

  for (const id of ['hn', 'arxiv', 'merge', 'ai', 'unique', 'newest', 'top10', 'out']) {
    await expect(page.getByTestId(`pipe-node-card-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId('seance-caption')).toContainText(summoned.name);
  await expect(page.getByTestId('catalog-tag-hn')).toHaveText('from the catalog');
  await expect(page.getByTestId('catalog-tag-arxiv')).toBeVisible();

  // The pipe runs on its own: nodes report their item counts.
  await expect(page.getByTestId('pipe-node-card-top10')).toHaveAttribute('aria-label', /items/, {
    timeout: 10_000,
  });
  await expect(page.getByTestId('seance-announcer')).toHaveText(
    `Summoned '${summoned.name}' with 8 nodes.`,
  );
});

// The class lives for 400 ms, so record it (and the animation it gets) as it appears.
async function recordMaterialize(target: Page): Promise<void> {
  await target.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __materialized: string[] }).__materialized = seen;
    // Sample on the next frame: reading styles inside the observer would force a layout in
    // the middle of React Flow measuring its nodes.
    new MutationObserver(() => {
      requestAnimationFrame(() => {
        document.querySelectorAll('.materialize').forEach((el) => {
          seen.push(getComputedStyle(el).animationName);
        });
      });
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  });
}

const seenAnimations = (target: Page): Promise<string[]> =>
  target.evaluate(() => (window as unknown as { __materialized: string[] }).__materialized);

async function summonDemo(page: Page): Promise<void> {
  await recordMaterialize(page);
  await mockApi(page);
  await page.goto('/');
  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect.poll(async () => (await seenAnimations(page)).length).toBeGreaterThan(0);
}

test('US1: the nodes materialize with an animation', async ({ page }) => {
  await summonDemo(page);

  expect(await seenAnimations(page)).toContain('seance-materialize');
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('US1: nodes appear without animation and the summon is still announced', async ({
    page,
  }) => {
    await summonDemo(page);

    expect(new Set(await seenAnimations(page))).toEqual(new Set(['none']));
    await expect(page.getByTestId('seance-announcer')).toHaveText(/^Summoned '.+' with 8 nodes\.$/);
  });
});

test('US1: the séance box has no accessibility violations', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('seance-example-ai-tech-news')).toBeVisible();

  const idle = await new AxeBuilder({ page }).include('[aria-label="Séance"]').analyze();
  expect(idle.violations).toEqual([]);

  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('seance-status')).toBeVisible();
  const summoning = await new AxeBuilder({ page }).include('[aria-label="Séance"]').analyze();
  expect(summoning.violations).toEqual([]);

  await expect(page.getByTestId('seance-caption')).toBeVisible();
  const placed = await new AxeBuilder({ page }).include('[aria-label="Séance"]').analyze();
  expect(placed.violations).toEqual([]);
});

test('US3: a summon asks before replacing edits, can be declined, undone, and survives a reload', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  const nameInput = page.getByLabel('Pipe name');
  await nameInput.fill('My edit');

  // Declining keeps the user's pipe.
  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(nameInput).toHaveValue('My edit');
  await expect(page.getByTestId('pipe-node-card-hn')).toHaveCount(0);

  // Confirming replaces it.
  await page.getByTestId('seance-summon').click();
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect(nameInput).toHaveValue(summoned.name);

  // The summoned pipe is kept in the browser draft.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect(page.getByLabel('Pipe name')).toHaveValue(summoned.name);

  // One undo brings the edited pipe back.
  await page.getByLabel('Pipe name').fill('Second edit');
  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByLabel('Pipe name')).toHaveValue(summoned.name);
  await page.locator('body').press('Control+z');
  await expect(page.getByLabel('Pipe name')).toHaveValue('Second edit');
});

test('A11y: the séance works from the keyboard alone and shows where focus is', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('seance-example-ai-tech-news')).toBeVisible();

  await page.getByTestId('seance-input').focus();
  await page.keyboard.type(DEMO);
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('seance-summon')).toBeFocused();
  const outline = await page
    .getByTestId('seance-summon')
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');

  await page.keyboard.press('Tab');
  await expect(page.getByTestId('seance-example-ai-tech-news')).toBeFocused();

  await page.getByTestId('seance-input').focus();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect(page.getByTestId('seance-caption')).toContainText(summoned.name);
});

test('A11y: no violations while confirming, after a failure, or when unavailable', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByLabel('Pipe name').fill('My edit');
  await page.getByTestId('seance-input').fill(DEMO);
  await page.getByTestId('seance-summon').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

  await page.unroute('**/api/medium/summon');
  await page.route('**/api/medium/summon', (route) =>
    route.fulfill(
      json({ outcome: 'failed', kind: 'checks_failed', message: 'x'.repeat(5), attempts: 2 }),
    ),
  );
  await page.getByTestId('seance-summon').click();
  await expect(page.getByTestId('seance-message')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.unroute('**/api/medium/status');
  await page.route('**/api/medium/status', (route) =>
    route.fulfill(json({ ...(status as object), available: false, reason: 'not_configured' })),
  );
  await page.reload();
  await expect(page.getByTestId('seance-unavailable')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('SC-005: a first-time visitor sees a summoned pipe with previews in 3 actions or fewer', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  let actions = 0;

  // Action 1: choose an example request.
  await page.getByTestId('seance-example-ai-tech-news').click();
  actions += 1;
  // Action 2: press Summon.
  await page.getByTestId('seance-summon').click();
  actions += 1;
  // Action 3, only if asked: confirm replacing the pipe.
  const dialog = page.getByRole('alertdialog');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await dialog.getByRole('button', { name: 'Replace' }).click();
    actions += 1;
  }

  await expect(page.getByTestId('pipe-node-card-top10')).toHaveAttribute('aria-label', /items/, {
    timeout: 10_000,
  });
  expect(actions).toBeLessThanOrEqual(3);
});
