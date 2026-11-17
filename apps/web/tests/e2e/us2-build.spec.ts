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

test('US2: build feed -> filter -> limit -> output from New, refuse invalid connection, configure, run, delete, undo/redo', async ({
  page,
}) => {
  let lastRunBody: Record<string, unknown> | null = null;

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
    lastRunBody = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(graveyardOk),
    });
  });

  await page.goto('/');

  // Start New pipe
  await page.getByRole('button', { name: 'New', exact: true }).click();

  const canvas = page.getByRole('application', { name: 'Pipe canvas' });
  await expect(canvas.locator('[data-testid^="pipe-node-card-"]')).toHaveCount(1);

  const palette = page.getByRole('complementary', { name: 'Summoning circle' });

  // Drag RSS / Atom feed, Filter, and Limit onto canvas positions
  await palette
    .getByRole('button', { name: /RSS \/ Atom feed/i })
    .dragTo(canvas, { targetPosition: { x: 100, y: 150 } });
  await palette
    .getByRole('button', { name: /^Filter/i })
    .dragTo(canvas, { targetPosition: { x: 340, y: 150 } });
  await palette
    .getByRole('button', { name: /^Limit/i })
    .dragTo(canvas, { targetPosition: { x: 580, y: 150 } });

  await expect(canvas.locator('[data-testid^="pipe-node-card-"]')).toHaveCount(4);

  // Connect feed -> filter -> limit -> out
  const connectNodes = async (fromId: string, toId: string) => {
    const fromCard = page.getByTestId(`pipe-node-card-${fromId}`);
    const toCard = page.getByTestId(`pipe-node-card-${toId}`);
    const sourceHandle = fromCard.locator('.react-flow__handle-right');
    const targetHandle = toCard.locator('.react-flow__handle-left');
    await sourceHandle.dragTo(targetHandle, { force: true });
  };

  await connectNodes('feed', 'filter');
  await connectNodes('filter', 'limit');
  await connectNodes('limit', 'out');

  // Try invalid connection limit -> feed and check toast
  const limitHandle = page.getByTestId('pipe-node-card-limit').locator('.react-flow__handle-right');
  const feedCard = page.getByTestId('pipe-node-card-feed');
  await limitHandle.dragTo(feedCard, { force: true });
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent('phantom-test-connect', {
        detail: { from: 'limit', to: 'feed' },
      }),
    );
  });
  await expect(page.getByText("Sources don't take inputs")).toBeVisible();

  // Configure feed URL, filter value, and limit count
  await page.getByTestId('pipe-node-card-feed').click();
  const sidePanel = page.getByRole('complementary', { name: 'Node settings' });
  await sidePanel.getByLabel('Url').fill('https://hnrss.org/frontpage');

  await page.getByTestId('pipe-node-card-filter').click();
  await sidePanel.getByLabel('Value').fill('AI');

  await page.getByTestId('pipe-node-card-limit').click();
  await sidePanel.getByLabel('Count').fill('5');

  // Press Run and check request body
  await page.getByRole('button', { name: /^Run/i }).click();
  await expect.poll(() => lastRunBody).not.toBeNull();
  const sentPipe = (
    lastRunBody as unknown as {
      pipe: { nodes: { id: string; config: Record<string, unknown> }[] };
    }
  ).pipe;
  expect(sentPipe.nodes.find((n) => n.id === 'feed')?.config).toEqual({
    url: 'https://hnrss.org/frontpage',
  });
  expect(sentPipe.nodes.find((n) => n.id === 'filter')?.config).toMatchObject({
    value: 'AI',
  });
  expect(sentPipe.nodes.find((n) => n.id === 'limit')?.config).toEqual({
    count: 5,
  });

  // Delete limit node via side panel Delete button or keyboard Delete, then Ctrl+Z and Ctrl+Shift+Z
  await sidePanel.getByRole('button', { name: 'Delete node' }).click();
  await expect(page.getByTestId('pipe-node-card-limit')).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('pipe-node-card-limit')).toHaveCount(1);

  await page.keyboard.press('Control+Shift+Z');
  await expect(page.getByTestId('pipe-node-card-limit')).toHaveCount(0);
});
