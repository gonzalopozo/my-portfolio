import { describe, expect, it } from 'vitest';
import { panoSubmissionSchema, spotifyOEmbedSchema } from '@/lib/schemas/music';
import { buildPanoTrack } from '../fixtures/music';

describe('Pano submissions', () => {
	it('accepts a current listen without optional fields and ignores provider-specific metadata', () => {
		const metadata = { track_name: ' Song ', artist_name: ' Artist ', extra: 'ignored' };
		const result = panoSubmissionSchema.parse({
			listen_type: 'playing_now',
			payload: [{ track_metadata: metadata }],
		});
		expect(result.payload[0].track_metadata).toEqual({
			track_name: 'Song',
			artist_name: 'Artist',
		});
	});

	it.each(['single', 'import'])('accepts a timed %s listen', (listen_type) => {
		expect(
			panoSubmissionSchema.safeParse({
				listen_type,
				payload: [{ listened_at: 1_767_225_600, track_metadata: buildPanoTrack() }],
			}).success,
		).toBe(true);
	});

	it.each([
		null,
		{},
		{ listen_type: 'playing_now', payload: [] },
		{ listen_type: 'playing_now', payload: [{ track_metadata: { track_name: 'Song' } }] },
		{
			listen_type: 'playing_now',
			payload: [{ track_metadata: buildPanoTrack({ track_name: ' ' }) }],
		},
		{ listen_type: 'single', payload: [{ track_metadata: buildPanoTrack() }] },
		{ listen_type: 'import', payload: [{ listened_at: -1, track_metadata: buildPanoTrack() }] },
	])('rejects a malformed submission: %j', (value) => {
		expect(panoSubmissionSchema.safeParse(value).success).toBe(false);
	});
});

describe('Spotify oEmbed schema', () => {
	it.each([
		null,
		{ provider_name: 'Other', thumbnail_url: 'https://i.scdn.co/image/a' },
		{ provider_name: 'Spotify', thumbnail_url: 42 },
	])('rejects malformed artwork data: %j', (value) => {
		expect(spotifyOEmbedSchema.safeParse(value).success).toBe(false);
	});
});
