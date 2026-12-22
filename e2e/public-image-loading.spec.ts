import { JSDOM } from 'jsdom';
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
			const { document } = new JSDOM(await response.text()).window;
			for (const image of [firstImage, secondImage]) {
				const element = document.querySelector(`img[alt="${image.title}"]`);
				expect(element?.getAttribute('style')).toContain('data:image/webp;base64,');
			}
			expect(
				document
					.querySelector('img[alt="Gonzalo Pozo, Full Stack Developer"]')
					?.getAttribute('style'),
			).toContain('data:image/');
			const legacy = document.querySelector(`img[alt="${legacyImage.title}"]`);
			expect(legacy?.getAttribute('style') ?? '').not.toContain('data:image/');
			const imageMetadata = document.querySelectorAll(
				'meta[property="og:image"], meta[name="twitter:image"]',
			);
			for (const metadata of imageMetadata) {
				expect(metadata.outerHTML).not.toContain('data:image/');
			}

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
