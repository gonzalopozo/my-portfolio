// cspell:ignore Twitterbot vnd
import { resolve, sep } from 'node:path';
import { JSDOM } from 'jsdom';
import { eq } from 'drizzle-orm';
import { openDatabase } from '../db/client';
import { projects } from '../db/schema/portfolio';
import { test, expect } from './fixtures';
import { fixtureUser } from '../tests/fixtures/database';
import { productionProjectImages } from '../tests/fixtures/production-project-images';

test.describe.configure({ mode: 'parallel' });

test('liveness is uncached and correlates the built release', async ({ request }) => {
	const response = await request.get('/api/health');
	expect(response.status()).toBe(200);
	expect(response.headers()['cache-control']).toContain('no-store');
	expect(await response.json()).toEqual({
		status: 'ok',
		release: process.env.RELEASE_SHA ?? 'local',
	});
});

test('readiness requires its separate credential', async ({ request }) => {
	expect((await request.get('/api/ready')).status()).toBe(401);
	expect(
		(
			await request.get('/api/ready', { headers: { authorization: 'Bearer invalid' } })
		).status(),
	).toBe(401);
	const response = await request.get('/api/ready', {
		headers: { authorization: `Bearer ${process.env.HEALTH_READINESS_TOKEN}` },
	});
	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({ status: 'ready' });
});

test('auth endpoints reject registration, invalid credentials and foreign origins', async ({
	request,
	baseURL,
}) => {
	expect((await request.get('/api/auth/ok')).status()).toBe(200);
	expect(await (await request.get('/api/auth/get-session')).json()).toBeNull();
	const signup = await request.post('/api/auth/sign-up/email', {
		headers: { origin: baseURL! },
		data: { name: 'No signup', email: 'signup@example.test', password: fixtureUser.password },
	});
	expect(signup.status()).toBe(400);
	expect(await signup.json()).toMatchObject({ code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED' });
	const invalid = await request.post('/api/auth/sign-in/email', {
		headers: { origin: baseURL! },
		data: { email: fixtureUser.email, password: 'incorrect' },
	});
	expect(invalid.status()).toBe(401);
	const foreign = await request.post('/api/auth/sign-in/email', {
		headers: { origin: 'https://attacker.invalid' },
		data: { email: fixtureUser.email, password: fixtureUser.password },
	});
	expect(foreign.status()).toBe(403);
});

test('invalid-session cleanup refuses cross-origin posts and clears cookies safely', async ({
	request,
	baseURL,
}) => {
	expect(
		(
			await request.post('/api/auth/clear-invalid-session', {
				headers: { origin: 'https://attacker.invalid' },
				maxRedirects: 0,
			})
		).status(),
	).toBe(403);
	const response = await request.post('/api/auth/clear-invalid-session', {
		headers: { origin: baseURL!, cookie: '__Secure-better-auth.session_token=forged' },
		maxRedirects: 0,
	});
	expect(response.status()).toBe(303);
	expect(new URL(response.headers().location, baseURL).pathname).toBe('/login');
	expect(response.headers()['set-cookie']).toContain('Max-Age=0');
});

test('portfolio and CMS share icons while social previews belong to the homepage', async ({
	request,
	baseURL,
}) => {
	if (!baseURL) throw new Error('The production test origin is required.');
	const origin = new URL(baseURL).origin;
	const iconSelector = 'head link[rel="icon"], head link[rel="apple-touch-icon"]';
	const socialSelector = 'meta[property^="og:"], meta[name^="twitter:"]';

	async function readDocument(path: string) {
		const response = await request.get(path, {
			headers: { 'user-agent': 'Twitterbot/1.0' },
			maxRedirects: 0,
		});
		expect(response.status()).toBe(200);
		const { document } = new JSDOM(await response.text()).window;
		const iconUrls = Array.from(
			document.querySelectorAll(iconSelector),
			(link) => link.getAttribute('href') ?? '',
		).sort();
		return { document, iconUrls };
	}

	const { document: home, iconUrls } = await readDocument('/');
	const { head } = home;
	const canonicalHomepage = new URL('https://www.gonzalopozo.dev/');
	const canonical = head.querySelectorAll('link[rel="canonical"]');
	const openGraphUrl = head.querySelectorAll('meta[property="og:url"]');
	expect(canonical).toHaveLength(1);
	expect(openGraphUrl).toHaveLength(1);
	expect(new URL(canonical[0]?.getAttribute('href') ?? '').href).toBe(canonicalHomepage.href);
	expect(new URL(openGraphUrl[0]?.getAttribute('content') ?? '').href).toBe(
		canonicalHomepage.href,
	);

	expect(iconUrls).toHaveLength(3);
	expect(head.querySelectorAll('link[rel="icon"][href^="/favicon.ico"]')).toHaveLength(1);
	expect(head.querySelectorAll('link[rel="icon"][type="image/png"][sizes="96x96"]')).toHaveLength(
		1,
	);
	const appleIcon = head.querySelectorAll(
		'link[rel="apple-touch-icon"][type="image/png"][sizes="180x180"]',
	);
	expect(appleIcon).toHaveLength(1);
	for (const href of iconUrls) {
		const icon = new URL(href, origin);
		expect(icon.origin).toBe(origin);
		const response = await request.get(icon.href, { maxRedirects: 0 });
		const mimeType =
			icon.pathname === '/favicon.ico'
				? /^image\/(?:x-icon|vnd\.microsoft\.icon)\b/
				: /^image\/png\b/;
		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toMatch(mimeType);
	}

	const openGraphImage = head.querySelectorAll('meta[property="og:image"]');
	expect(openGraphImage).toHaveLength(1);
	const image = new URL(openGraphImage[0]?.getAttribute('content') ?? '');
	// This project uses a production build without a Vercel deployment hostname.
	expect(image.origin).toBe(canonicalHomepage.origin);
	expect(head.querySelector('meta[property="og:image:type"]')?.getAttribute('content')).toBe(
		'image/png',
	);
	expect(head.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe(
		'1672',
	);
	expect(head.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe(
		'941',
	);
	expect(
		head.querySelector('meta[property="og:image:alt"]')?.getAttribute('content')?.trim(),
	).toBe(
		'Gonzalo Pozo’s full-stack developer portfolio, with a preview of its project, experience, and skills cards.',
	);
	expect(head.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe(
		'summary_large_image',
	);
	const twitterImage = head.querySelectorAll('meta[name="twitter:image"]');
	expect(twitterImage).toHaveLength(1);
	expect(twitterImage[0]?.getAttribute('content')).toBe(image.href);
	// Follow the deployed metadata path on the isolated server.
	const imageResponse = await request.get(`${origin}${image.pathname}${image.search}`, {
		maxRedirects: 0,
	});
	expect(imageResponse.status()).toBe(200);
	expect(imageResponse.headers()['content-type']).toMatch(/^image\/png\b/);

	const login = await readDocument('/login');
	expect(login.iconUrls).toEqual(iconUrls);
	expect(login.document.querySelectorAll(socialSelector)).toHaveLength(0);

	const signIn = await request.post('/api/auth/sign-in/email', {
		headers: { origin },
		data: { email: fixtureUser.email, password: fixtureUser.password },
	});
	expect(signIn.status()).toBe(200);
	const dashboard = await readDocument('/dashboard');
	expect(dashboard.document.querySelector('h1')?.textContent).toContain('You are logged in:');
	expect(dashboard.iconUrls).toEqual(iconUrls);
	expect(dashboard.document.querySelectorAll(socialSelector)).toHaveLength(0);
});

test(
	'OG preview backfill refreshes previously cached public HTML',
	{ lock: '-exclusive-' },
	async ({ request }) => {
		const directory = resolve(process.env.TEST_FIXTURE_DIRECTORY ?? '');
		const url = `file:${resolve(directory, 'test.db')}`;
		if (
			process.env.APP_ENV !== 'test' ||
			process.env.PORTFOLIO_TEST_BUILD !== 'true' ||
			process.env.VERCEL ||
			!directory.startsWith(`${resolve('.ci')}${sep}database-`) ||
			process.env.TURSO_DATABASE_URL !== url ||
			!process.env.CRON_SECRET
		) {
			throw new Error('Backfill acceptance requires the owned production test fixture.');
		}
		const project = productionProjectImages[2];
		const endpoint = '/api/cron/og-images';
		const headers = { authorization: `Bearer ${process.env.CRON_SECRET}` };
		async function previewStyle() {
			const response = await request.get('/');
			expect(response.ok()).toBe(true);
			const { document } = new JSDOM(await response.text()).window;
			const image = document.querySelectorAll(`img[alt="${project.title}"]`);
			expect(image).toHaveLength(1);
			return image[0]?.getAttribute('style') ?? '';
		}

		expect((await request.post(`${endpoint}?mode=apply`)).status()).toBe(401);
		expect(await previewStyle()).not.toContain('data:image/webp');
		const database = openDatabase({ url });
		try {
			const initial = await database.db.query.projects.findFirst({
				where: eq(projects.id, project.id),
			});
			if (!initial) throw new Error('The project image fixture was not seeded.');

			const dryRun = await request.post(`${endpoint}?afterId=2`, { headers });
			expect(dryRun.ok()).toBe(true);
			expect(await dryRun.json()).toMatchObject({
				records: [{ id: project.id, status: 'ready' }],
			});
			expect(await previewStyle()).not.toContain('data:image/webp');

			try {
				const applied = await request.post(`${endpoint}?afterId=2&mode=apply`, { headers });
				expect(applied.ok()).toBe(true);
				expect(await applied.json()).toMatchObject({
					records: [{ id: project.id, status: 'updated' }],
				});
				expect(await previewStyle()).toContain('data:image/webp;base64,');
			} finally {
				await database.db
					.update(projects)
					.set({
						ogImageBlurDataUrl: initial.ogImageBlurDataUrl,
						updatedAt: projects.updatedAt,
					})
					.where(eq(projects.id, project.id));
				const cleared = await request.post(
					`${endpoint}?afterId=${Number.MAX_SAFE_INTEGER}&mode=apply`,
					{ headers },
				);
				expect(cleared.ok()).toBe(true);
				expect(await previewStyle()).not.toContain('data:image/webp');
			}
		} finally {
			database.client.close();
		}
	},
);
