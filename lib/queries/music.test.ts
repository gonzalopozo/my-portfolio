import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import {
	buildListen,
	buildSpotifyArtwork,
	COVER_ART_ENDPOINT,
	COVER_ART_RELEASE_ID,
	LISTENBRAINZ_FIXTURE_USERNAME,
	LISTENBRAINZ_HISTORY_ENDPOINT,
	LISTENBRAINZ_PLAYING_NOW_ENDPOINT,
	listenBrainzResponse,
	SPOTIFY_ARTWORK_ENDPOINT,
	SPOTIFY_THUMBNAIL_URL,
	SPOTIFY_TRACK_URL,
} from '../../tests/fixtures/music';
import { setupNetwork } from '../../tests/fixtures/setup-network';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

import { getTrack, getMusicSnapshot } from '@/lib/queries/music';

const server = setupNetwork(
	http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, () => listenBrainzResponse([], true)),
	http.get(LISTENBRAINZ_HISTORY_ENDPOINT, () => listenBrainzResponse()),
	http.get(SPOTIFY_ARTWORK_ENDPOINT, () => HttpResponse.json(buildSpotifyArtwork())),
);

const completedListen = { ...buildListen(), listened_at: 1_767_225_600 };
const mappedListen = buildListen({
	mbid_mapping: {
		caa_release_mbid: COVER_ART_RELEASE_ID,
		url_rels: [{ url: SPOTIFY_TRACK_URL }],
	},
});

beforeEach(() => {
	vi.stubEnv('LISTENBRAINZ_USERNAME', LISTENBRAINZ_FIXTURE_USERNAME);
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('music playback', () => {
	it('prefers the active track and retains its exact Spotify link and artwork', async () => {
		server.use(
			http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, () =>
				listenBrainzResponse(
					[buildListen({ additional_info: { spotify_id: SPOTIFY_TRACK_URL } })],
					true,
				),
			),
			http.get(LISTENBRAINZ_HISTORY_ENDPOINT, () =>
				listenBrainzResponse([
					{ ...completedListen, track_metadata: { track_name: 'Older track' } },
				]),
			),
		);

		await expect(getTrack()).resolves.toMatchObject({
			isOnline: true,
			trackName: 'Come Together',
			spotifyUrl: SPOTIFY_TRACK_URL,
			artworkUrl: SPOTIFY_THUMBNAIL_URL,
			spotifyArtworkUrl: SPOTIFY_THUMBNAIL_URL,
			playedAtUnix: null,
		});
	});

	it('uses the latest completed listen when the playing-now flag has no track', async () => {
		server.use(
			http.get(LISTENBRAINZ_HISTORY_ENDPOINT, ({ request }) => {
				expect(new URL(request.url).searchParams.get('count')).toBe('1');
				expect(request.headers.get('user-agent')).toContain('gonzalopozo.dev');
				return listenBrainzResponse([completedListen]);
			}),
		);

		await expect(getTrack()).resolves.toMatchObject({
			isOnline: false,
			playedAtUnix: completedListen.listened_at,
			trackName: 'Come Together',
			spotifyUrl:
				'https://open.spotify.com/search/Come%20Together%20The%20Beatles%20Abbey%20Road',
			artworkUrl: null,
		});
	});

	it('reports a failed live lookup while still showing completed history', async () => {
		server.use(
			http.get(
				LISTENBRAINZ_PLAYING_NOW_ENDPOINT,
				() => new HttpResponse(null, { status: 503 }),
			),
			http.get(LISTENBRAINZ_HISTORY_ENDPOINT, () => listenBrainzResponse([completedListen])),
		);
		const snapshot = await getMusicSnapshot();
		expect(snapshot.status).toBe('degraded');
		expect(snapshot.track?.isOnline).toBe(false);
		expect(snapshot.integrations[0]).toMatchObject({
			integration: 'listenbrainz-playing-now',
			status: 'failed',
			issues: [{ code: 'http-error', httpStatus: 503 }],
		});
	});

	it('reports missing configuration without contacting the provider', async () => {
		vi.stubEnv('LISTENBRAINZ_USERNAME', ' ');
		const requested = vi.fn(() => listenBrainzResponse());
		server.use(
			http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, requested),
			http.get(LISTENBRAINZ_HISTORY_ENDPOINT, requested),
		);
		await expect(getMusicSnapshot()).resolves.toMatchObject({
			track: null,
			status: 'unavailable',
			integrations: [
				{ status: 'failed', issues: [{ code: 'missing-configuration' }] },
				{ status: 'skipped' },
			],
		});
		expect(requested).not.toHaveBeenCalled();
	});

	it('reports an empty history without a provider failure', async () => {
		await expect(getMusicSnapshot()).resolves.toMatchObject({ status: 'empty', track: null });
		expect(console.error).not.toHaveBeenCalled();
		expect(console.warn).not.toHaveBeenCalled();
	});

	it('reports malformed responses without displaying raw provider data', async () => {
		server.use(
			http.get(LISTENBRAINZ_HISTORY_ENDPOINT, () =>
				HttpResponse.json({ details: 'raw data' }),
			),
		);
		const snapshot = await getMusicSnapshot();
		expect(snapshot.status).toBe('unavailable');
		expect(snapshot.track).toBeNull();
		expect(snapshot.integrations[1].issues[0]?.code).toBe('invalid-response');
		expect(JSON.stringify(snapshot)).not.toContain('raw data');
	});
});

describe('music artwork', () => {
	it('uses archive artwork and the mapped track link without looking up Spotify artwork', async () => {
		const spotifyRequested = vi.fn(() => HttpResponse.json(buildSpotifyArtwork()));
		server.use(
			http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, () => listenBrainzResponse([mappedListen])),
			http.head(
				COVER_ART_ENDPOINT,
				() =>
					new HttpResponse(null, {
						status: 307,
						headers: { location: 'https://archive.org/download/cover.jpg' },
					}),
			),
			http.get(SPOTIFY_ARTWORK_ENDPOINT, spotifyRequested),
		);
		await expect(getTrack()).resolves.toMatchObject({
			artworkUrl: COVER_ART_ENDPOINT,
			spotifyUrl: SPOTIFY_TRACK_URL,
			spotifyArtworkUrl: null,
		});
		expect(spotifyRequested).not.toHaveBeenCalled();
	});

	it('uses Spotify oEmbed when the mapped archive cover is missing', async () => {
		server.use(
			http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, () => listenBrainzResponse([mappedListen])),
			http.head(COVER_ART_ENDPOINT, () => new HttpResponse(null, { status: 404 })),
		);
		const snapshot = await getMusicSnapshot();
		expect(snapshot.status).toBe('healthy');
		expect(snapshot.track?.artworkUrl).toBe(SPOTIFY_THUMBNAIL_URL);
	});

	it('rejects unrelated artwork redirects and keeps the track if there is no thumbnail', async () => {
		server.use(
			http.get(LISTENBRAINZ_PLAYING_NOW_ENDPOINT, () => listenBrainzResponse([mappedListen])),
			http.head(
				COVER_ART_ENDPOINT,
				() =>
					new HttpResponse(null, {
						status: 307,
						headers: { location: 'https://unrelated.example.test/cover.jpg' },
					}),
			),
			http.get(SPOTIFY_ARTWORK_ENDPOINT, () =>
				HttpResponse.json(buildSpotifyArtwork({ thumbnail_url: null })),
			),
		);
		const snapshot = await getMusicSnapshot();
		expect(snapshot.status).toBe('degraded');
		expect(snapshot.track).toMatchObject({ artworkUrl: null, spotifyUrl: SPOTIFY_TRACK_URL });
		expect(snapshot.integrations[2].issues[0]?.code).toBe('invalid-url');
	});
});
