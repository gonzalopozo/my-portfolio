import { describe, expect, it } from 'vitest';
import { listenBrainzResponseSchema, spotifyOEmbedSchema } from '@/lib/schemas/music';

describe('music provider schemas', () => {
	it.each([
		null,
		{},
		{ payload: null },
		{ payload: { listens: [{ track_metadata: { track_name: 42 } }] } },
	])('rejects malformed recent-track data: %j', (value) =>
		expect(listenBrainzResponseSchema.safeParse(value).success).toBe(false),
	);

	it('accepts an idle playing-now response even when the response flag is true', () => {
		const value = { payload: { listens: [], playing_now: true } };
		expect(listenBrainzResponseSchema.parse(value).payload.listens).toEqual([]);
	});

	it('accepts a track without optional artist, album, date, and link metadata', () => {
		expect(
			listenBrainzResponseSchema.safeParse({
				payload: { listens: [{ track_metadata: { track_name: 'Song' } }] },
			}).success,
		).toBe(true);
	});

	it.each([' ', 'x'.repeat(1001)])('rejects unusable track titles', (track_name) => {
		expect(
			listenBrainzResponseSchema.safeParse({
				payload: { listens: [{ track_metadata: { track_name } }] },
			}).success,
		).toBe(false);
	});

	it.each([
		null,
		{ provider_name: 'Other', thumbnail_url: 'https://i.scdn.co/image/a' },
		{ provider_name: 'Spotify', thumbnail_url: 42 },
	])('rejects malformed oEmbed data: %j', (value) => {
		expect(spotifyOEmbedSchema.safeParse(value).success).toBe(false);
	});
});
