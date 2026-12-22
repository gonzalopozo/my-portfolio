import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/music-store', () => ({ readMusicRecord: vi.fn() }));

import { getMusicSnapshot, getMusicState } from '@/lib/queries/music';
import { readMusicRecord } from '@/lib/music-store';
import {
	FIXTURE_WINDOWS_TOKEN,
	SPOTIFY_THUMBNAIL_URL,
	SPOTIFY_TRACK_URL,
} from '../../tests/fixtures/music';

const start = new Date('2026-12-14T12:00:00Z').getTime();
const playback = {
	id: 1,
	revision: 4,
	trackKey: 'fixture',
	trackName: 'Come Together',
	artistName: 'The Beatles',
	albumName: 'Abbey Road',
	observedAt: start,
	lastReceiptAt: start,
	playingUntil: start + 10_000,
	delivery: 'success',
} as const;

afterEach(() => {
	vi.useRealTimers();
	vi.resetAllMocks();
	vi.unstubAllEnvs();
});

describe('portfolio music state from Turso', () => {
	it('returns an empty public snapshot when Pano is disabled', async () => {
		vi.stubEnv('PANO_WINDOWS_TOKEN', undefined);
		vi.stubEnv('PANO_ANDROID_TOKEN', undefined);
		await expect(getMusicState()).resolves.toEqual({
			version: 1,
			revision: 0,
			track: null,
			playingUntil: null,
		});
		expect(readMusicRecord).not.toHaveBeenCalled();
	});

	it('preserves the latest reported song after live playback expires', async () => {
		vi.stubEnv('PANO_WINDOWS_TOKEN', FIXTURE_WINDOWS_TOKEN);
		vi.useFakeTimers();
		vi.setSystemTime(start);
		vi.mocked(readMusicRecord).mockResolvedValue({ playback, match: null });
		await expect(getMusicState()).resolves.toMatchObject({
			revision: 4,
			track: {
				isOnline: true,
				trackName: 'Come Together',
				artistName: 'The Beatles',
				artworkUrl: null,
				spotifyUrl:
					'https://open.spotify.com/search/Come%20Together%20The%20Beatles%20Abbey%20Road',
			},
		});
		vi.setSystemTime(start + 10_000);
		await expect(getMusicState()).resolves.toMatchObject({
			revision: 4,
			track: { isOnline: false, trackName: 'Come Together', playedAtUnix: start / 1000 },
		});
	});

	it('returns the matched cover and keeps delivery incidents in the protected diagnostics', async () => {
		vi.stubEnv('PANO_WINDOWS_TOKEN', FIXTURE_WINDOWS_TOKEN);
		vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fixture.upstash.io');
		vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'synthetic');
		vi.mocked(readMusicRecord).mockResolvedValue({
			playback: { ...playback, delivery: 'failed' },
			match: {
				trackKey: playback.trackKey,
				spotifyUrl: SPOTIFY_TRACK_URL,
				artworkUrl: SPOTIFY_THUMBNAIL_URL,
				searchStatus: 'success',
				artworkStatus: 'success',
				issues: [],
				correlationId: 'fixture',
				checkedAt: start,
				retryAt: start,
				leaseId: null,
				leaseUntil: 0,
			},
		});
		const publicState = await getMusicState();
		expect(publicState.track).toMatchObject({
			spotifyUrl: SPOTIFY_TRACK_URL,
			artworkUrl: SPOTIFY_THUMBNAIL_URL,
		});
		expect(publicState).not.toHaveProperty('integrations');
		const diagnostics = await getMusicSnapshot();
		expect(diagnostics.status).toBe('degraded');
		expect(diagnostics.lastReceiptAt).toBe(new Date(start).toISOString());
		expect(diagnostics.integrations).toContainEqual(
			expect.objectContaining({
				integration: 'realtime',
				status: 'failed',
			}),
		);
	});
});
