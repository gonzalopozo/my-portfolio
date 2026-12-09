import { load } from 'cheerio';
import { productionProjectImages } from '../tests/fixtures/production-project-images';
import { expect, test } from './fixtures';

test.use({ viewport: { width: 1440, height: 1080 }, colorScheme: 'light' });
test.skip(
	({ browserName, hasTouch }) => browserName !== 'chromium' || Boolean(hasTouch),
	'This blur-up test uses desktop Chromium.',
);

test(
	'server-rendered blur previews clear independently as their images load',
	{ lock: '-exclusive-' },
	async ({ page }) => {
		const [firstImage, secondImage, legacyImage] = productionProjectImages;
		const first = Promise.withResolvers<void>();
		const second = Promise.withResolvers<void>();
		await page.route(
			(url) => url.pathname === '/_next/image',
			async (route) => {
				const src = new URL(route.request().url()).searchParams.get('url');
				if (src?.endsWith(firstImage.path)) await first.promise;
				if (src?.endsWith(secondImage.path)) await second.promise;
				await route.fallback();
			},
		);
		try {
			const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
			if (!response) throw new Error('The public HTML was not delivered.');
			const policy = response.headers()['content-security-policy'];
			expect(policy).toMatch(/(?:^|; )img-src [^;]*\bdata:/);
			expect(policy).toMatch(/(?:^|; )style-src [^;]*'unsafe-inline'/);
			const html = load(await response.text());
			for (const image of [firstImage, secondImage]) {
				expect(html(`img[alt="${image.title}"]`).attr('style')).toContain(
					'data:image/webp;base64,',
				);
			}
			expect(
				html('img[alt="Gonzalo Pozo, Full Stack Developer"]').first().attr('style'),
			).toContain('data:image/');
			expect(html(`img[alt="${legacyImage.title}"]`).attr('style') ?? '').not.toContain(
				'data:image/',
			);
			const imageMetadata = html('meta[property="og:image"], meta[name="twitter:image"]');
			expect(imageMetadata.toString()).not.toContain('data:image/');

			const firstCard = page.getByRole('img', { name: firstImage.title, exact: true });
			const secondCard = page.getByRole('img', { name: secondImage.title, exact: true });
			await expect(firstCard).toHaveCSS('background-image', /^url\(/);
			await expect(secondCard).toHaveCSS('background-image', /^url\(/);
			await expect(page.locator('[data-portfolio-grid]')).toHaveAttribute(
				'data-grid-ready',
				'true',
			);
			const firstBox = await firstCard.boundingBox();
			const secondBox = await secondCard.boundingBox();
			first.resolve();
			await expect(firstCard).toHaveCSS('background-image', 'none');
			await expect(secondCard).toHaveCSS('background-image', /^url\(/);
			second.resolve();
			await expect(secondCard).toHaveCSS('background-image', 'none');
			expect(await firstCard.boundingBox()).toEqual(firstBox);
			expect(await secondCard.boundingBox()).toEqual(secondBox);
		} finally {
			first.resolve();
			second.resolve();
			await page.unrouteAll({ behavior: 'wait' });
		}
	},
);
