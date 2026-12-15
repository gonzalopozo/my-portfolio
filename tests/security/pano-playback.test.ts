import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	buildPanoTrack,
	buildPlayingNow,
	FIXTURE_ANDROID_TOKEN,
	FIXTURE_WINDOWS_TOKEN,
} from '../fixtures/music';

vi.mock('server-only', () => ({}));

import { getPlaybackObservation } from '@/lib/pano-observation';
import { hasPanoToken, isPanoConfigured } from '@/lib/pano-playback';

afterEach(() => vi.unstubAllEnvs());

describe('Pano credentials and timestamps', () => {
	it('accepts either configured device token and rejects other authorization', () => {
		vi.stubEnv('PANO_WINDOWS_TOKEN', FIXTURE_WINDOWS_TOKEN);
		vi.stubEnv('PANO_ANDROID_TOKEN', FIXTURE_ANDROID_TOKEN);
		expect(isPanoConfigured()).toBe(true);
		expect(hasPanoToken(`Token ${FIXTURE_WINDOWS_TOKEN}`)).toBe(true);
		expect(hasPanoToken(`Token ${FIXTURE_ANDROID_TOKEN}`)).toBe(true);
		expect(hasPanoToken(`Bearer ${FIXTURE_WINDOWS_TOKEN}`)).toBe(false);
		expect(hasPanoToken(`Token ${'ef'.repeat(32)}`)).toBe(false);
		expect(hasPanoToken(null)).toBe(false);
	});

	it('ignores malformed configuration', () => {
		vi.stubEnv('PANO_WINDOWS_TOKEN', 'short');
		vi.stubEnv('PANO_ANDROID_TOKEN', undefined);
		expect(isPanoConfigured()).toBe(false);
		expect(hasPanoToken('Token short')).toBe(false);
	});

	it('uses the receipt time and duration for a now-playing report', () => {
		const now = 1_767_225_600_000;
		expect(
			getPlaybackObservation(buildPlayingNow({ additional_info: null }), now),
		).toMatchObject({
			observedAt: now,
			playingUntil: now + 180_000,
		});
	});

	it('keeps the newest plausible listen in a queued batch', () => {
		const now = 1_767_225_600_000;
		const track = buildPanoTrack();
		expect(
			getPlaybackObservation(
				{
					listen_type: 'import',
					payload: [
						{
							listened_at: now / 1000 - 20,
							track_metadata: { ...track, track_name: 'Newest song' },
						},
						{
							listened_at: now / 1000 + 500,
							track_metadata: { ...track, track_name: 'Future song' },
						},
						{ listened_at: now / 1000 - 180, track_metadata: track },
					],
				},
				now,
			),
		).toMatchObject({
			trackName: 'Newest song',
			observedAt: now - 20_000,
			playingUntil: null,
		});
	});
});
