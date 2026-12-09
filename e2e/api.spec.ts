import { resolve, sep } from 'node:path';
import { load } from 'cheerio';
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
			const html = load(await response.text());
			const image = html(`img[alt="${project.title}"]`);
			expect(image).toHaveLength(1);
			return image.attr('style') ?? '';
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
