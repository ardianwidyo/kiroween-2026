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
