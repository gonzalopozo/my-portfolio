import { createHash } from 'node:crypto';
import type { PanoSubmission } from '@/lib/schemas/music';

const DEFAULT_DURATION = 180_000;
const MAX_DURATION = 900_000;
const MAX_CLOCK_SKEW = 300_000;

export interface PlaybackObservation {
	trackKey: string;
	trackName: string;
	artistName: string;
	albumName: string | null;
	observedAt: number;
	playingUntil: number | null;
	receivedAt: number;
}

export function getPlaybackObservation(
	submission: PanoSubmission,
	receivedAt: number,
): PlaybackObservation | null {
	if (submission.listen_type === 'playing_now') {
		const { track_metadata: metadata } = submission.payload[0];
		const duration = Math.min(
			metadata.additional_info?.duration_ms ?? DEFAULT_DURATION,
			MAX_DURATION,
		);
		return observation(metadata, receivedAt, receivedAt, receivedAt + duration);
	}

	const latest = submission.payload.reduce<(typeof submission.payload)[number] | null>(
		(current, listen) =>
			listen.listened_at * 1000 <= receivedAt + MAX_CLOCK_SKEW &&
			(!current || listen.listened_at > current.listened_at)
				? listen
				: current,
		null,
	);
	return latest
		? observation(
				latest.track_metadata,
				Math.min(latest.listened_at * 1000, receivedAt),
				receivedAt,
				null,
			)
		: null;
}

function observation(
	metadata: PanoSubmission['payload'][number]['track_metadata'],
	observedAt: number,
	receivedAt: number,
	playingUntil: number | null,
): PlaybackObservation {
	const { track_name: trackName, artist_name: artistName, release_name: releaseName } = metadata;
	const albumName = releaseName || null;
	const identity = [trackName, artistName, albumName ?? ''].map((value) =>
		value.normalize('NFC').replace(/\s+/gu, ' ').toLowerCase(),
	);

	return {
		trackKey: createHash('sha256').update(JSON.stringify(identity)).digest('hex'),
		trackName,
		artistName,
		albumName,
		observedAt,
		playingUntil,
		receivedAt,
	};
}
