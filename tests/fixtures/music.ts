import type { z } from '../../lib/zod';
import type { PanoSubmission, spotifyOEmbedSchema } from '../../lib/schemas/music';

export const SPOTIFY_ARTWORK_ENDPOINT = 'https://open.spotify.com/oembed';
export const SPOTIFY_TRACK_URL = 'https://open.spotify.com/track/3qovVqQWqHRZ8B';
export const SPOTIFY_THUMBNAIL_URL =
	'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e020e61ccc192d563f763decbb8';
export const SECOND_SPOTIFY_TRACK_URL = 'https://open.spotify.com/track/4qovVqQWqHRZ8C';
export const SECOND_SPOTIFY_THUMBNAIL_URL = 'https://i.scdn.co/image/fixture-second-cover';
export const FIXTURE_REDIS_URL = 'https://fixture.upstash.io';
export const FIXTURE_REDIS_TOKEN = 'synthetic-redis-token';
export const FIXTURE_WINDOWS_TOKEN = 'ab'.repeat(32);
export const FIXTURE_ANDROID_TOKEN = 'cd'.repeat(32);

type SpotifyArtwork = z.infer<typeof spotifyOEmbedSchema>;
type TrackMetadata = PanoSubmission['payload'][number]['track_metadata'];

export function buildPanoTrack(overrides: Partial<TrackMetadata> = {}): TrackMetadata {
	return {
		track_name: 'Come Together',
		artist_name: 'The Beatles',
		release_name: 'Abbey Road',
		additional_info: { duration_ms: 259_000 },
		...overrides,
	};
}

export function buildPlayingNow(overrides: Partial<TrackMetadata> = {}): PanoSubmission {
	return { listen_type: 'playing_now', payload: [{ track_metadata: buildPanoTrack(overrides) }] };
}

export function buildSpotifyArtwork(overrides: Partial<SpotifyArtwork> = {}): SpotifyArtwork {
	return { provider_name: 'Spotify', thumbnail_url: SPOTIFY_THUMBNAIL_URL, ...overrides };
}
