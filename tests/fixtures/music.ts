import { HttpResponse } from 'msw/http';
import type { z } from '../../lib/zod';
import type { ListenBrainzListen, spotifyOEmbedSchema } from '../../lib/schemas/music';

export const LISTENBRAINZ_FIXTURE_USERNAME = 'fixture';
const LISTENBRAINZ_USER_URL = `https://api.listenbrainz.org/1/user/${LISTENBRAINZ_FIXTURE_USERNAME}`;
export const LISTENBRAINZ_PLAYING_NOW_ENDPOINT = `${LISTENBRAINZ_USER_URL}/playing-now`;
export const LISTENBRAINZ_HISTORY_ENDPOINT = `${LISTENBRAINZ_USER_URL}/listens`;
export const COVER_ART_RELEASE_ID = 'f1418001-7f1e-46af-bfdb-95faeded8841';
export const COVER_ART_ENDPOINT = `https://coverartarchive.org/release/${COVER_ART_RELEASE_ID}/front-500`;
export const SPOTIFY_ARTWORK_ENDPOINT = 'https://open.spotify.com/oembed';
export const SPOTIFY_TRACK_URL = 'https://open.spotify.com/track/3qovVqQWqHRZ8B';
export const SPOTIFY_THUMBNAIL_URL =
	'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e020e61ccc192d563f763decbb8';

type SpotifyArtwork = z.infer<typeof spotifyOEmbedSchema>;

export function buildListen(
	overrides: Partial<ListenBrainzListen['track_metadata']> = {},
): ListenBrainzListen {
	return {
		track_metadata: {
			track_name: 'Come Together',
			artist_name: 'The Beatles',
			release_name: 'Abbey Road',
			...overrides,
		},
	};
}

export function listenBrainzResponse(listens: ListenBrainzListen[] = [], playingNow = false) {
	return HttpResponse.json({
		payload: { count: listens.length, listens, playing_now: playingNow },
	});
}

export function buildSpotifyArtwork(overrides: Partial<SpotifyArtwork> = {}): SpotifyArtwork {
	return { provider_name: 'Spotify', thumbnail_url: SPOTIFY_THUMBNAIL_URL, ...overrides };
}
