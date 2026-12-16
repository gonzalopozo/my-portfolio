import type { WebSocketRoute } from '@playwright/test';
import { resolve } from 'node:path';
import { openDatabase } from '../db/client';
import { musicPlayback, musicSpotifyMatches } from '../db/schema/music';
import { getPlaybackObservation } from '../lib/pano-observation';
import { isMusicPublicState } from '../lib/music-public-state';
import type { PanoSubmission } from '../lib/schemas/music';
import {
	buildPlayingNow,
	FIXTURE_ANDROID_TOKEN,
	FIXTURE_WINDOWS_TOKEN,
	SECOND_SPOTIFY_TRACK_URL,
	SPOTIFY_TRACK_URL,
} from '../tests/fixtures/music';
import { test, expect } from './fixtures';
import { writeFixtureScenario } from './fixture-support';

const submitPath = '/api/music/pano/1/submit-listens?return_msid=true';
const first = buildPlayingNow();
const second = buildPlayingNow({
	track_name: 'Dreams',
	artist_name: 'Fleetwood Mac',
	release_name: 'Rumours',
	additional_info: { duration_ms: 25_000 },
});

async function resetPlayback(seed: boolean) {
	const directory = resolve(process.env.TEST_FIXTURE_DIRECTORY ?? '');
	if (
		process.env.APP_ENV !== 'test' ||
		process.env.PORTFOLIO_TEST_BUILD !== 'true' ||
		process.env.VERCEL ||
		!directory.startsWith(`${resolve('.ci')}/database-`)
	)
		throw new Error('Music state requires an owned fixture database.');

	const { db, client } = openDatabase({ url: `file:${directory}/test.db` });
	try {
		await db.delete(musicPlayback);
		await db.delete(musicSpotifyMatches);
		if (seed) {
			for (const [submission, spotifyUrl] of [
				[first, SPOTIFY_TRACK_URL],
				[second, SECOND_SPOTIFY_TRACK_URL],
			] as const) {
				const track = getPlaybackObservation(submission, Date.now());
				if (!track) throw new Error('Invalid music test track.');
				// Pre-resolve the exact link so the real enrichment path calls the offline oEmbed fixture.
				await db.insert(musicSpotifyMatches).values({
					trackKey: track.trackKey,
					spotifyUrl,
					searchStatus: 'success',
					artworkStatus: 'skipped',
					issues: [],
					retryAt: 0,
					leaseUntil: 0,
				});
			}
		}
	} finally {
		client.close();
	}
}

function panoHeaders(token: string) {
	return { Authorization: `Token ${token}`, 'Content-Type': 'application/json' };
}

test.describe('live portfolio music', () => {
	test.describe.configure({ mode: 'parallel' });
	test.beforeEach(async () => {
		await writeFixtureScenario('music.txt', 'artwork');
		await resetPlayback(true);
	});
	test.afterEach(async () => {
		await resetPlayback(false);
		await writeFixtureScenario('music.txt', 'artwork');
	});

	test(
		'updates the track and its Spotify cover, reconnects, and keeps the last reported song',
		{ lock: '-exclusive-' },
		async ({ page }) => {
			await page.clock.install();
			const sockets: WebSocketRoute[] = [];
			await page.routeWebSocket('**/api/music/live', (socket) => {
				socket.connectToServer();
				sockets.push(socket);
			});
			await page.goto('/');
			const music = page.locator('[data-portfolio-card="music"]');
			await music.scrollIntoViewIfNeeded();
			await expect(music.getByText('No recent music', { exact: true })).toBeVisible();
			await expect.poll(() => sockets.length).toBe(1);

			const validated = await page.request.get('/api/music/pano/1/validate-token', {
				headers: panoHeaders(FIXTURE_WINDOWS_TOKEN),
			});
			await expect(validated).toBeOK();
			expect(await validated.json()).toEqual({ valid: true, user_name: 'portfolio' });
			const rejected = await page.request.post(submitPath, { data: first });
			expect(rejected.status()).toBe(401);
			const invalid = await page.request.post(submitPath, {
				headers: panoHeaders(FIXTURE_WINDOWS_TOKEN),
				data: { listen_type: 'playing_now', payload: [] },
			});
			expect(invalid.status()).toBe(400);

			async function submit(data: PanoSubmission, token: string) {
				const response = await page.request.post(submitPath, {
					headers: panoHeaders(token),
					data,
				});
				await expect(response).toBeOK();
				expect(await response.json()).toMatchObject({ status: 'ok' });
			}

			await writeFixtureScenario('music.txt', 'failure');
			await submit(first, FIXTURE_WINDOWS_TOKEN);
			await expect(music.getByText('Come Together', { exact: true })).toBeVisible();
			await expect(music.getByText('The Beatles', { exact: true })).toBeVisible();
			await expect(music.locator(`a[href="${SPOTIFY_TRACK_URL}"]`).first()).toBeAttached();
			await expect(music.getByText('Currently playing', { exact: true })).toBeAttached();
			await expect
				.poll(async () => {
					const response = await page.request.get('/api/music');
					const state: unknown = await response.json();
					return isMusicPublicState(state) ? state.revision : null;
				})
				.toBe(2);

			await writeFixtureScenario('music.txt', 'artwork');
			await submit(second, FIXTURE_ANDROID_TOKEN);
			await expect(music.getByText('Dreams', { exact: true })).toBeVisible();
			await expect(music.getByText('Fleetwood Mac', { exact: true })).toBeVisible();
			await expect(
				music.locator(`a[href="${SECOND_SPOTIFY_TRACK_URL}"]`).first(),
			).toBeAttached();
			const cover = music.locator('img[alt=""]');
			await expect(cover).toBeVisible();
			await expect
				.poll(() =>
					cover.evaluate((image) =>
						image instanceof HTMLImageElement ? image.naturalWidth : 0,
					),
				)
				.toBeGreaterThan(0);

			const fallback = page.waitForResponse(
				(response) =>
					new URL(response.url()).pathname === '/api/music' &&
					response.request().resourceType() === 'fetch',
			);
			await sockets[0].close({ code: 1012 });
			expect((await fallback).ok()).toBe(true);
			await page.clock.runFor(1500);
			await expect.poll(() => sockets.length).toBeGreaterThan(1);
			await page.clock.fastForward(30_000);
			await expect(music.getByText('Last played', { exact: true })).toBeAttached();
			await expect(music.getByText('Dreams', { exact: true })).toBeVisible();
		},
	);
});
