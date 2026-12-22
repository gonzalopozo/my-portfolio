import { expect, expectNoAxeViolations, test } from './fixtures';

test.describe.configure({ mode: 'parallel' });

for (const colorScheme of ['light', 'dark'] as const) {
	test(`homepage passes axe checks in ${colorScheme} mode`, async ({ page }) => {
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await page.goto('/');
		const grid = page.locator('[data-portfolio-grid]');
		await expect(page.locator('html')).toContainClass(colorScheme);
		await expect(grid).toHaveAttribute('data-grid-ready', 'true');
		await expectNoAxeViolations(page, `the homepage in ${colorScheme} mode`);
	});
}

test('login page has no automated WCAG A/AA violations', async ({ page }) => {
	await page.goto('/login');
	await expectNoAxeViolations(page, 'the login page');
});

test('navigation errors remain recoverable', async ({ page }) => {
	const response = await page.goto('/this-route-does-not-exist');
	expect(response?.status()).toBe(404);
	await page.goto('/', { waitUntil: 'domcontentloaded' });
	await expect(page.getByRole('main')).toBeVisible();
});

test('toast hosts are restricted to administrative pages', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('main')).toBeVisible();
	await expect(page.locator('[data-sonner-toaster]')).toHaveCount(0);
	await expect(page.getByRole('region', { name: /^Notifications/ })).toHaveCount(0);
	await page.goto('/login');
	await expect(page.getByRole('button', { name: 'Login!' })).toBeVisible();
	await expect(page.getByRole('region', { name: /^Notifications/ })).toHaveCount(1);
	await page.goto('/');
	await expect(page.getByRole('main')).toBeVisible();
	await expect(page.locator('[data-sonner-toaster]')).toHaveCount(0);
	await expect(page.getByRole('region', { name: /^Notifications/ })).toHaveCount(0);
	await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});
