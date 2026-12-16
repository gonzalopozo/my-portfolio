import type { Track } from '@/lib/types';

export interface MusicPublicState {
	version: 1;
	revision: number;
	track: Track | null;
	playingUntil: number | null;
}

export const EMPTY_MUSIC_STATE: MusicPublicState = {
	version: 1,
	revision: 0,
	track: null,
	playingUntil: null,
};

function isNullableString(value: unknown): value is string | null {
	return value === null || typeof value === 'string';
}

function isNullableTimestamp(value: unknown): value is number | null {
	return (
		value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
	);
}

function isTrack(value: unknown): value is Track {
	if (!value || typeof value !== 'object') return false;
	const track = value as Record<string, unknown>;
	return (
		typeof track.isOnline === 'boolean' &&
		typeof track.trackName === 'string' &&
		isNullableString(track.artistName) &&
		isNullableString(track.albumName) &&
		isNullableString(track.artworkUrl) &&
		isNullableString(track.spotifyUrl) &&
		isNullableString(track.spotifyArtworkUrl) &&
		isNullableTimestamp(track.playedAtUnix) &&
		isNullableString(track.playedAtLabel)
	);
}

export function isMusicPublicState(value: unknown): value is MusicPublicState {
	if (!value || typeof value !== 'object') return false;
	const state = value as Record<string, unknown>;
	return (
		state.version === 1 &&
		typeof state.revision === 'number' &&
		Number.isSafeInteger(state.revision) &&
		state.revision >= 0 &&
		isNullableTimestamp(state.playingUntil) &&
		(state.track === null || isTrack(state.track))
	);
}
