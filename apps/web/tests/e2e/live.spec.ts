import { expect, test } from '@playwright/test';

test(
  'live smoke: open example -> Run -> output count > 0 within 15s (T082)',
  { tag: '@live' },
  async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('pipe-node-card-hn')).toBeVisible();

    await page.getByRole('button', { name: /Run/i }).click();

    await expect(async () => {
      const count = await page.getByTestId('output-item').count();
      expect(count).toBeGreaterThan(0);
    }).toPass({ timeout: 15000 });
  },
);

test(
  'live smoke: summon the demo request -> previews on the nodes within 20s',
  { tag: '@live' },
  async ({ page }) => {
    const demo =
      'Merge tech news from Hacker News and arXiv AI, keep only items mentioning AI, remove duplicates, newest first, top 10.';
    await page.goto('/');
    await page.getByTestId('seance-input').fill(demo);

    await page.getByTestId('seance-summon').click();

    await expect(page.getByTestId('seance-caption')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('pipe-node-card-out')).toHaveAttribute('aria-label', /items/, {
      timeout: 20000,
    });
  },
);
