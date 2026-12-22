import type { musicPlayback, musicSpotifyMatches } from '@/db/schema/music';
import { EMPTY_MUSIC_STATE, type MusicPublicState } from '@/lib/music-public-state';
import {
	buildSpotifyTrackSearchUrl,
	validateSpotifyArtworkUrl,
	validateSpotifyTrackUrl,
} from '@/lib/spotify-utils';

const playedAtFormatter = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	timeZone: 'UTC',
});

export type MusicRecord = {
	playback: typeof musicPlayback.$inferSelect;
	match: typeof musicSpotifyMatches.$inferSelect | null;
} | null;

export function toPublicState(record: MusicRecord, now = Date.now()): MusicPublicState {
	if (!record) return EMPTY_MUSIC_STATE;
	const { playback, match } = record;
	const { trackName, artistName, albumName, observedAt, playingUntil, revision } = playback;
	const exactUrl = validateSpotifyTrackUrl(match?.spotifyUrl);
	const artworkUrl = exactUrl ? validateSpotifyArtworkUrl(match?.artworkUrl) : null;

	return {
		version: 1,
		revision,
		playingUntil,
		track: {
			isOnline: playingUntil !== null && playingUntil > now,
			trackName,
			artistName,
			albumName,
			artworkUrl,
			spotifyUrl:
				exactUrl ?? buildSpotifyTrackSearchUrl({ trackName, artistName, albumName }),
			spotifyArtworkUrl: artworkUrl,
			playedAtUnix: Math.floor(observedAt / 1000),
			playedAtLabel: playedAtFormatter.format(observedAt),
		},
	};
}
