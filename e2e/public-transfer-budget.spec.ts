import {
	measurePublicPage,
	publicDesktop,
	PUBLIC_FIRST_SCREEN_LIMIT_BYTES,
} from '../scripts/public-page-transfer.mjs';
import { expect, test } from './fixtures';

test.describe.configure({ mode: 'parallel' });
test.use(publicDesktop);
test.skip(
	({ browserName, hasTouch }) => browserName !== 'chromium' || Boolean(hasTouch),
	'The first-screen baseline uses desktop Chromium.',
);

test(
	'keeps the cold public first screen under 550 KB before the live map',
	{ lock: '-exclusive-' },
	async ({ page }, testInfo) => {
		const result = await measurePublicPage(page, '/', false);
		await testInfo.attach('public-first-screen', {
			body: JSON.stringify(result),
			contentType: 'application/json',
		});
		expect(result.mapState).toBe('preview');
		expect(result.byType.document).toBeGreaterThan(0);
		expect(result.byType.script).toBeGreaterThan(0);
		expect(result.byType.image).toBeGreaterThan(0);
		expect(result.bytes).toBeLessThan(PUBLIC_FIRST_SCREEN_LIMIT_BYTES);
	},
);

test('records the public transfer with automatic map loading', async ({ page }, testInfo) => {
	test.setTimeout(60_000);
	const result = await measurePublicPage(page, '/', true);
	await testInfo.attach('public-with-automatic-map', {
		body: JSON.stringify(result),
		contentType: 'application/json',
	});
	expect(['ready', 'fallback']).toContain(result.mapState);
});
