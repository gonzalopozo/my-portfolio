import 'server-only';

import { randomUUID } from 'node:crypto';
import { unstable_rethrow } from 'next/navigation';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { EMPTY_MUSIC_STATE, type MusicPublicState } from '@/lib/music-public-state';
import { isMusicRedisConfigured } from '@/lib/music-redis';
import type { MusicIntegrationStatus, MusicSnapshot } from '@/lib/music-status';
import { readMusicRecord } from '@/lib/music-store';
import { isPanoConfigured } from '@/lib/pano-playback';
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

type MusicRecord = Awaited<ReturnType<typeof readMusicRecord>>;

function toPublicState(record: MusicRecord, now = Date.now()): MusicPublicState {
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

export async function getMusicState(): Promise<MusicPublicState> {
	return isPanoConfigured() ? toPublicState(await readMusicRecord()) : EMPTY_MUSIC_STATE;
}

export async function getMusicSnapshot(): Promise<MusicSnapshot> {
	const configured = isPanoConfigured();
	const checkedAt = Date.now();
	const readReference = randomUUID();
	const integrations: MusicIntegrationStatus[] = [];
	let record: MusicRecord = null;

	try {
		if (configured) record = await readMusicRecord();
		integrations.push({
			integration: 'pano',
			status: configured ? (record ? 'success' : 'empty') : 'failed',
			issues: configured
				? []
				: [
						{
							integration: 'pano',
							operation: 'configuration',
							code: 'missing-configuration',
						},
					],
		});
	} catch (error) {
		unstable_rethrow(error);
		const failure: MusicIntegrationStatus = {
			integration: 'pano',
			status: 'failed',
			issues: [{ integration: 'pano', operation: 'persistence', code: 'database-error' }],
		};
		reportMusicIssues(failure.issues, readReference);
		integrations.push(failure);
	}

	const { match, playback } = record ?? {};
	const delivery: MusicIntegrationStatus = {
		integration: 'realtime',
		status: 'skipped',
		issues: [],
	};
	if (configured && !isMusicRedisConfigured()) {
		delivery.issues.push({
			integration: 'realtime',
			operation: 'configuration',
			code: 'missing-configuration',
		});
	} else if (playback?.delivery === 'failed') {
		delivery.status = 'failed';
		delivery.issues.push({
			integration: 'realtime',
			operation: 'publish',
			code: 'delivery-failed',
		});
	} else if (playback?.delivery === 'success') {
		delivery.status = 'success';
	}
	integrations.push(
		{
			integration: 'spotify-search',
			status: match?.searchStatus ?? 'skipped',
			issues: match?.issues.filter((issue) => issue.integration === 'spotify-search') ?? [],
		},
		{
			integration: 'spotify-artwork',
			status: match?.artworkStatus ?? 'skipped',
			issues: match?.issues.filter((issue) => issue.integration === 'spotify-artwork') ?? [],
		},
		delivery,
	);

	const { track } = toPublicState(record);
	const hasIssues = integrations.some(({ issues }) => issues.length > 0);
	const status = track
		? hasIssues
			? 'degraded'
			: 'healthy'
		: hasIssues
			? 'unavailable'
			: 'empty';
	return {
		track,
		status,
		checkedAt: new Date(match?.checkedAt ?? checkedAt).toISOString(),
		lastReceiptAt: playback ? new Date(playback.lastReceiptAt).toISOString() : null,
		correlationId: match?.correlationId ?? readReference,
		integrations,
	};
}
