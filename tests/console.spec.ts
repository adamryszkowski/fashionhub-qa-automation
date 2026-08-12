import { test, expect, type Page } from '@playwright/test';

interface CapturedError {
  source: 'console' | 'pageerror';
  message: string;
}

/**
 * Attaches listeners before any navigation happens, so errors fired during
 * the initial page load are never missed. Only console messages of type
 * 'error' are captured - console.log/info/warn are expected application
 * noise, not failures.
 */
function trackPageErrors(page: Page): CapturedError[] {
  const errors: CapturedError[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push({ source: 'console', message: msg.text() });
    }
  });

  page.on('pageerror', (err) => {
    errors.push({ source: 'pageerror', message: err.message });
  });

  return errors;
}

test.describe('Console error detection', () => {
  test('homepage loads without console or page errors', async ({ page }) => {
    const errors = trackPageErrors(page);

    // Note: an empty path (not '/') is intentional - against a baseURL like
    // ".../fashionhub/", a leading slash would resolve to the site root
    // instead of the app root and produce a false-positive 404.
    //
    // waitUntil: 'load' (not the default 'networkidle' many examples reach
    // for) is used deliberately - Playwright itself advises against relying
    // on networkidle for app-readiness, since polling/analytics/long-lived
    // connections can keep the network "busy" indefinitely. A concrete,
    // user-facing assertion is used instead to know the app has rendered.
    await page.goto('', { waitUntil: 'load' });
    await expect(page.getByRole('heading', { name: 'FashionHub', exact: true })).toBeVisible();

    expect(errors, `Unexpected errors were captured:\n${JSON.stringify(errors, null, 2)}`).toEqual([]);
  });

  // The About page ships with a deliberate console.error (per the challenge brief).
  // This test does not assert "no errors" - it proves the detection mechanism
  // above actually catches errors when they occur, instead of trusting it blindly.
  test('about page contains the known intentional console error', async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto('about.html', { waitUntil: 'load' });
    await expect(page.getByRole('heading', { name: 'FashionHub', exact: true })).toBeVisible();

    expect(errors).toContainEqual(
      expect.objectContaining({
        source: 'console',
        message: expect.stringMatching(/intentional error/i),
      }),
    );
  });
});
