import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** A fixture as plain JSON; only the parts these tests change are typed. */
interface RunJson {
  result: { output: unknown[]; nodes: Record<string, unknown> };
  [key: string]: unknown;
}
const readJson = <T = Record<string, unknown>>(relative: string): T =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, relative), 'utf8')) as T;

const ID = 'a2b3c4d5e6f7';
const definition = readJson('../fixtures/publish/published-get.json');
const sharedRun = readJson<RunJson>('../fixtures/publish/share-run.json');
const gone = readJson('../fixtures/publish/error-gone.json');

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

interface Options {
  readonly definitionDelayMs?: number;
  readonly run?: RunJson;
  readonly goneNow?: boolean;
}

async function mockApi(page: Page, options: Options = {}): Promise<void> {
  await page.route(`**/api/published/${ID}`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.definitionDelayMs ?? 0));
    await route.fulfill(options.goneNow ? json(gone, 404) : json(definition));
  });
  await page.route(`**/api/published/${ID}/run`, (route) =>
    route.fulfill(json(options.run ?? sharedRun)),
  );
}

function withCursedHn(): RunJson {
  const run = structuredClone(sharedRun);
  run.result.nodes['hn'] = {
    status: 'error',
    count: 0,
    preview: [],
    warnings: [],
    truncated: false,
    upstreamErrors: [],
    durationMs: 5,
    error: {
      code: 'http_status',
      message: "Source 'Hacker News' returned 404 Not Found",
      hint: 'Check that the address still exists.',
    },
  };
  return run;
}

const noViolations = async (page: Page): Promise<void> => {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('US10: the share page shows the pipe with no palette, side panel or Publish', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/p/${ID}`);

  await expect(page.getByTestId('share-title')).toHaveText('Two Sources');
  await expect(page.getByTestId('share-description')).toContainText('Hacker News and arXiv');
  for (const id of ['hn', 'arxiv', 'merge', 'newest', 'out']) {
    await expect(page.getByTestId(`pipe-node-card-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId('share-readonly')).toHaveText('This page is read-only.');
  await expect(page.getByTestId('publish-open')).toHaveCount(0);
  await expect(page.getByText('Summoning circle')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tidy up' })).toHaveCount(0);
  await noViolations(page);
});

test('US10: nodes cannot be dragged or deleted, but the graph pans and zooms', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/p/${ID}`);
  const card = page.getByTestId('pipe-node-card-hn');
  await expect(card).toBeVisible();

  await card.scrollIntoViewIfNeeded();
  // A drag on a node pans the whole graph (the node itself stays put): compare two nodes.
  const gap = async () => {
    const one = (await card.boundingBox())!;
    const two = (await page.getByTestId('pipe-node-card-arxiv').boundingBox())!;
    return { dx: two.x - one.x, dy: two.y - one.y };
  };
  const viewport = page.locator('.react-flow__viewport');
  const beforeDrag = await viewport.getAttribute('style');
  const before = (await card.boundingBox())!;
  const gapBefore = await gap();
  const centerX = before.x + before.width / 2;
  const centerY = before.y + before.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 140, centerY + 90, { steps: 6 });
  await page.mouse.up();
  const gapAfter = await gap();
  expect(Math.abs(gapAfter.dx - gapBefore.dx)).toBeLessThan(2);
  expect(Math.abs(gapAfter.dy - gapBefore.dy)).toBeLessThan(2);
  await expect.poll(() => viewport.getAttribute('style')).not.toBe(beforeDrag); // it panned

  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

  const beforeZoom = await viewport.getAttribute('style');
  await page.getByRole('button', { name: 'zoom in' }).click();
  await expect.poll(() => viewport.getAttribute('style')).not.toBe(beforeZoom);
});

test('US10: Run shows statuses, the items and how old they are', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/p/${ID}`);

  await page.getByTestId('share-run').click();

  await expect(page.getByTestId('share-age')).toHaveText('As of 42 seconds ago');
  await expect(page.getByText('LLM Agents in the Midnight Crypt')).toBeVisible();
  await expect(page.getByTestId('pipe-node-card-hn')).toHaveAttribute('aria-label', /items/);
  await expect(page.getByTestId('share-announcer')).toHaveText('Run finished: 2 items');
  await noViolations(page);
});

test('US10: a cursed node shows its message and the read-only note, never Exorcise', async ({
  page,
}) => {
  await mockApi(page, { run: withCursedHn() });
  await page.goto(`/p/${ID}`);

  await page.getByTestId('share-run').click();

  const card = page.getByTestId('tombstone-card-hn');
  await expect(card).toContainText("Source 'Hacker News' returned 404 Not Found");
  await expect(page.getByTestId('tombstone-readonly-hn')).toHaveText(
    'This page is read-only. Open a copy in the editor to fix it.',
  );
  await expect(page.getByRole('button', { name: 'Exorcise' })).toHaveCount(0);
  await noViolations(page);
});

test('US10: a link that was laid to rest shows the tombstone page', async ({ page }) => {
  await mockApi(page, { goneNow: true });
  await page.goto(`/p/${ID}`);

  await expect(page.getByTestId('share-gone')).toContainText('This pipe has been laid to rest.');
  await expect(page.getByRole('link', { name: 'Back to Phantom Pipes' })).toHaveAttribute(
    'href',
    '/',
  );
  await noViolations(page);
});

test('US10: at phone width Run works and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await mockApi(page);
  await page.goto(`/p/${ID}`);

  await page.getByTestId('share-run').click();

  await expect(page.getByTestId('share-age')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await noViolations(page);
});

test('US10: hostile item text is plain text and a javascript: link is not clickable', async ({
  page,
}) => {
  const run = structuredClone(sharedRun);
  run.result.output = [
    {
      title: 'Fish & chips <img src=x onerror=window.__pwned=1>',
      link: 'javascript:window.__pwned=1',
      published: '2026-11-17T03:00:00Z',
      summary: '<script>window.__pwned=1</script>',
      extra: {},
    },
  ];
  await mockApi(page, { run });
  await page.goto(`/p/${ID}`);

  await page.getByTestId('share-run').click();

  await expect(page.getByText(/Fish & chips/)).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned),
  ).toBeUndefined();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('US10: the name and graph show within 3 seconds with the API delayed by 300 ms', async ({
  page,
}) => {
  await mockApi(page, { definitionDelayMs: 300 });
  const started = Date.now();

  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible({ timeout: 3000 });
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible({ timeout: 3000 });

  expect(Date.now() - started).toBeLessThan(3000);
});

test('US10: with browser storage blocked the page still loads and runs', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = (): never => {
      throw new Error('blocked');
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
    Storage.prototype.removeItem = blocked;
  });
  await mockApi(page);
  await page.goto(`/p/${ID}`);

  await expect(page.getByTestId('share-title')).toBeVisible();
  await page.getByTestId('share-run').click();
  await expect(page.getByTestId('share-age')).toBeVisible();
});

test('US10: the page asks search engines not to index it', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible();

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

async function mockEditorApi(page: Page, writes: string[]): Promise<void> {
  await page.route('**/api/pipes', (route) => route.fulfill(json({ pipes: [] })));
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
  await page.route('**/api/pipes/run', (route) => route.fulfill(json(sharedRun.result)));
  await page.route(`**/api/published/${ID}`, async (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().method());
    await route.fulfill(json(definition));
  });
}

test('US10: Open a copy leads to the editor with the same pipe, unlinked from the shared one', async ({
  page,
}) => {
  const writes: string[] = [];
  await mockEditorApi(page, writes);
  await mockApi(page);
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible();

  await page.getByTestId('share-copy').click();

  await expect(page.getByLabel('Pipe name')).toHaveValue('Two Sources');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(page.url()).not.toContain('copy=');

  await page.getByLabel('Pipe name').fill('My own version');
  await expect(page.getByLabel('Pipe name')).toHaveValue('My own version');
  expect(writes).toEqual([]); // nothing was sent to the shared pipe
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toHaveText('Two Sources');
});

test('US10: with unsaved work the replace confirmation appears and Ctrl+Z brings the earlier pipe back', async ({
  page,
}) => {
  const writes: string[] = [];
  await mockEditorApi(page, writes);
  await mockApi(page);
  const mine = {
    ...(readJson(
      '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json',
    ) as object),
    name: 'My Work',
  };
  await page.addInitScript((pipe) => {
    if (!window.localStorage.getItem('phantom-pipes:draft:v1')) {
      window.localStorage.setItem(
        'phantom-pipes:draft:v1',
        JSON.stringify({
          format: 'phantom-pipes.editor/v1',
          savedAt: new Date().toISOString(),
          pipe,
          layout: {},
          settings: { livePreview: true },
        }),
      );
    }
  }, mine);
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible();

  await page.getByTestId('share-copy').click();

  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Replace current pipe?');
  await dialog.getByRole('button', { name: 'Open the copy' }).click();
  await expect(page.getByLabel('Pipe name')).toHaveValue('Two Sources');

  await page.locator('body').press('Control+z');

  await expect(page.getByLabel('Pipe name')).toHaveValue('My Work');
});

test('US10 a11y: the share page works from the keyboard alone', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible();

  await page.getByTestId('share-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('share-age')).toHaveText('As of 42 seconds ago');
  await expect(page.getByTestId('share-announcer')).toHaveText('Run finished: 2 items');

  await page.getByTestId('share-copy-json').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('share-announcer')).toHaveText('Copied');

  // The output list is reachable and readable by keyboard.
  await page.getByTestId('share-run').focus();
  const reached = new Set<string>();
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab');
    reached.add(
      (await page.evaluate(() =>
        document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid'),
      )) ?? '',
    );
  }
  expect([...reached].some((id) => id.startsWith('output') || id.includes('item'))).toBe(true);
});

test('US10 a11y: focus is visible, reduced motion works, and axe finds nothing in each state', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page);
  await page.goto(`/p/${ID}`);
  await expect(page.getByTestId('share-title')).toBeVisible();

  await page.getByTestId('share-run').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const outline = await page
    .getByTestId('share-run')
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  await noViolations(page);

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('share-age')).toBeVisible();
  await noViolations(page);
});
