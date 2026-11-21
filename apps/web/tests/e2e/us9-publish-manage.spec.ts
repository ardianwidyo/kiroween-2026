import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readJson = <T = Record<string, unknown>>(relative: string): T =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, relative), 'utf8')) as T;

interface Published {
  id: string;
  manageKey: string;
  links: { page: string; json: string; rss: string };
}
const created = readJson<Published>('../fixtures/publish/publish-201.json');
const definition = readJson('../fixtures/publish/published-get.json');
const graveyardPipe = readJson(
  '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json',
);
const graveyardOk = readJson('../fixtures/run/graveyard-ok.json');

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** A fake service that remembers what was done to the pipe. */
interface Service {
  version: number;
  gone: boolean;
  keysSeen: (string | undefined)[];
  methods: string[];
}

async function mockApi(page: Page, service: Service): Promise<void> {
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
  await page.route('**/api/published', (route) => route.fulfill(json(created, 201)));
  await page.route(`**/api/published/${created.id}`, async (route) => {
    const request = route.request();
    service.methods.push(request.method());
    if (request.method() === 'GET') {
      await route.fulfill(
        service.gone
          ? json({ error: { code: 'pipe_gone', message: 'This pipe has been laid to rest.' } }, 404)
          : json(definition),
      );
      return;
    }
    const key = request.headers()['x-manage-key'];
    service.keysSeen.push(key);
    if (key !== created.manageKey) {
      await route.fulfill(
        json(
          { error: { code: 'invalid_manage_key', message: 'That key does not open this pipe.' } },
          401,
        ),
      );
      return;
    }
    if (request.method() === 'PUT') {
      service.version += 1;
      await route.fulfill(json(definition));
    } else {
      service.gone = true;
      await route.fulfill({ status: 204 });
    }
  });
  // The feed, as the service would serve it: the items change with each update.
  await page.route(`**/p/${created.id}.json`, (route) =>
    route.fulfill(json({ items: [{ title: `version ${service.version}` }] })),
  );
}

const freshService = (): Service => ({ version: 1, gone: false, keysSeen: [], methods: [] });

async function publishAndWaitForDraft(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await page.getByTestId('publish-open').click();
  await page.getByTestId('publish-submit').click();
  await expect(page.getByTestId('publish-key')).toBeVisible();
  // The draft autosave waits 500 ms after a change.
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('phantom-pipes:draft:v1')))
    .toContain(created.id);
}

async function reopenPanel(page: Page): Promise<void> {
  await page.reload();
  await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();
  await page.getByTestId('publish-open').click();
}

test('US9: Update asks first, keeps the same links and the feed then serves the new version', async ({
  page,
}) => {
  const service = freshService();
  await mockApi(page, service);
  await publishAndWaitForDraft(page);
  await reopenPanel(page);
  await expect(page.getByTestId('publish-link-page')).toHaveValue(created.links.page);

  await page.getByTestId('publish-submit').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    'Replace the published version? The old version will no longer be available.',
  );
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(service.methods).not.toContain('PUT');

  await page.getByTestId('publish-submit').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Update' }).click();

  await expect(page.getByTestId('publish-announcer')).toHaveText('Updated.');
  await expect(page.getByTestId('publish-link-page')).toHaveValue(created.links.page);
  expect(service.version).toBe(2);
  expect(service.keysSeen).toEqual([created.manageKey]); // the key went in the header
  const feed = await page.evaluate(
    async (id) => (await fetch(`/p/${id}.json`)).json() as Promise<{ items: { title: string }[] }>,
    created.id,
  );
  expect(feed.items[0]?.title).toBe('version 2');
});

test('US9: Unpublish asks first and then the panel returns to its unpublished state', async ({
  page,
}) => {
  const service = freshService();
  await mockApi(page, service);
  await publishAndWaitForDraft(page);
  await reopenPanel(page);
  await expect(page.getByTestId('publish-unpublish')).toBeVisible();

  await page.getByTestId('publish-unpublish').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Lay this pipe to rest? Its three links will stop working.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(service.methods).not.toContain('DELETE');

  await page.getByTestId('publish-unpublish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish' }).click();

  await expect(page.getByTestId('publish-announcer')).toHaveText('Laid to rest.');
  await expect(page.getByTestId('publish-submit')).toHaveText('Publish');
  await expect(page.getByTestId('publish-unpublish')).toHaveCount(0);
  const keys = await page.evaluate(() => window.localStorage.getItem('phantom-pipes:keys:v1'));
  expect(keys ?? '').not.toContain(created.manageKey);
  expect(service.gone).toBe(true);
});

test('US9: after the key is lost the editor says so and offers a new copy', async ({ page }) => {
  const service = freshService();
  await mockApi(page, service);
  await publishAndWaitForDraft(page);
  await page.evaluate(() => window.localStorage.removeItem('phantom-pipes:keys:v1'));

  await reopenPanel(page);

  await expect(page.getByTestId('publish-message')).toContainText(
    'published from another browser, or its key was lost',
  );
  await expect(page.getByTestId('publish-submit')).toHaveText('Publish a new copy');
  // The panel only: the canvas behind it shows "Not run yet" in a muted colour that is a known
  // contrast gap of the editor (spec 002), not part of this feature.
  const audit = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(audit.violations).toEqual([]);
});

async function secondBrowser(browser: Browser, draft: string, service: Service): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((value) => {
    window.localStorage.setItem('phantom-pipes:draft:v1', value);
  }, draft);
  await mockApi(page, service);
  return page;
}

test('US9: a second browser can manage the pipe after entering the key', async ({
  page,
  browser,
}) => {
  const service = freshService();
  await mockApi(page, service);
  await publishAndWaitForDraft(page);
  const draft = (await page.evaluate(() => window.localStorage.getItem('phantom-pipes:draft:v1')))!;
  expect(draft).not.toContain(created.manageKey);

  const other = await secondBrowser(browser, draft, service);
  await other.goto('/');
  await expect(other.getByTestId('pipe-node-card-hn')).toBeVisible();
  await other.getByTestId('publish-open').click();
  await expect(other.getByTestId('publish-message')).toContainText('key was lost');

  await other.getByTestId('publish-key-input').fill(created.manageKey);
  await other.getByTestId('publish-key-save').click();
  await expect(other.getByTestId('publish-unpublish')).toBeVisible();
  await other.getByTestId('publish-submit').click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Update' }).click();

  await expect(other.getByTestId('publish-announcer')).toHaveText('Updated.');
  expect(service.version).toBe(2);
  await other.context().close();
});

test('US9: a wrong key is refused and nothing changes', async ({ page, browser }) => {
  const service = freshService();
  await mockApi(page, service);
  await publishAndWaitForDraft(page);
  const draft = (await page.evaluate(() => window.localStorage.getItem('phantom-pipes:draft:v1')))!;

  const other = await secondBrowser(browser, draft, service);
  await other.goto('/');
  await expect(other.getByTestId('pipe-node-card-hn')).toBeVisible();
  await other.getByTestId('publish-open').click();
  await other.getByTestId('publish-key-input').fill('not-the-right-key-at-all-123456789');
  await other.getByTestId('publish-key-save').click();
  await other.getByTestId('publish-submit').click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Update' }).click();

  await expect(other.getByTestId('publish-message')).toHaveText(
    'That key does not open this pipe.',
  );
  expect(service.version).toBe(1);
  await other.context().close();
});
