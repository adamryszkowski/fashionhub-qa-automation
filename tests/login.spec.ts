import { test, expect } from '@playwright/test';

// Public demo credentials for this challenge; overridable via env vars.
const USERNAME = process.env.DEMO_USERNAME || 'demouser';
const PASSWORD = process.env.DEMO_PASSWORD || 'fashion123';

test.describe('Login', () => {
  test('customer can log in with valid credentials', async ({ page }) => {
    await page.goto('login.html');

    // The page also renders a "Create account" form whose fields share the
    // same labels (Username/Password), so the login form is scoped by its
    // stable id to keep the locators unambiguous.
    const loginForm = page.locator('#loginForm');
    await loginForm.getByLabel('Username').fill(USERNAME);
    await loginForm.getByLabel('Password').fill(PASSWORD);
    await loginForm.getByRole('button', { name: 'Login' }).click();

    // Clicking Login is not proof of authentication - assert the actual
    // post-login state: redirect to the account page plus user-specific,
    // authenticated-only content.
    await expect(page).toHaveURL(/account\.html$/);
    await expect(page.getByRole('heading', { name: `Welcome, ${USERNAME}!` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  });
});
