import 'server-only';

import { and, eq, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { musicPlayback, musicSpotifyMatches } from '@/db/schema/music';
import type { PlaybackObservation } from '@/lib/pano-observation';
import type { MusicResult } from '@/lib/music-status';

const PLAYBACK_ID = 1;
const DUPLICATE_WINDOW = 2500;
const MATCH_LEASE = 60_000;
const MATCH_RETRY_DELAY = 15 * 60_000;

export async function savePlayback(observation: PlaybackObservation, database = db) {
	const { receivedAt, ...track } = observation;
	const differentOrInactive = or(
		ne(musicPlayback.trackKey, track.trackKey),
		isNull(musicPlayback.playingUntil),
		lte(musicPlayback.playingUntil, track.observedAt),
	);
	const replacesExisting =
		track.playingUntil === null
			? and(lt(musicPlayback.observedAt, track.observedAt), differentOrInactive)
			: and(
					lte(musicPlayback.observedAt, track.observedAt),
					or(
						differentOrInactive,
						lte(musicPlayback.observedAt, track.observedAt - DUPLICATE_WINDOW),
					),
				);

	const [saved] = await database
		.insert(musicPlayback)
		.values({
			id: PLAYBACK_ID,
			revision: 1,
			...track,
			lastReceiptAt: receivedAt,
			delivery: 'pending',
		})
		.onConflictDoUpdate({
			target: musicPlayback.id,
			setWhere: replacesExisting,
			set: {
				...track,
				revision: sql`${musicPlayback.revision} + 1`,
				lastReceiptAt: sql`max(${musicPlayback.lastReceiptAt}, ${receivedAt})`,
				delivery: 'pending',
			},
		})
		.returning({ revision: musicPlayback.revision });

	if (!saved) {
		await database
			.update(musicPlayback)
			.set({ lastReceiptAt: receivedAt })
			.where(
				and(eq(musicPlayback.id, PLAYBACK_ID), lt(musicPlayback.lastReceiptAt, receivedAt)),
			);
	}
	return saved?.revision ?? null;
}

export async function readMusicRecord(database = db) {
	const records = await database
		.select({ playback: musicPlayback, match: musicSpotifyMatches })
		.from(musicPlayback)
		.leftJoin(musicSpotifyMatches, eq(musicPlayback.trackKey, musicSpotifyMatches.trackKey))
		.where(eq(musicPlayback.id, PLAYBACK_ID));
	return records.at(0) ?? null;
}

export async function recordMusicDelivery(
	revision: number,
	delivery: 'success' | 'failed' | 'skipped',
	database = db,
) {
	await database
		.update(musicPlayback)
		.set({ delivery })
		.where(and(eq(musicPlayback.id, PLAYBACK_ID), eq(musicPlayback.revision, revision)));
}

export async function claimSpotifyMatch(
	trackKey: string,
	leaseId: string,
	now: number,
	force = false,
	database = db,
) {
	const [match] = await database
		.insert(musicSpotifyMatches)
		.values({
			trackKey,
			searchStatus: 'skipped',
			artworkStatus: 'skipped',
			issues: [],
			retryAt: 0,
			leaseId,
			leaseUntil: now + MATCH_LEASE,
		})
		.onConflictDoUpdate({
			target: musicSpotifyMatches.trackKey,
			set: { leaseId, leaseUntil: now + MATCH_LEASE },
			setWhere: and(
				lte(musicSpotifyMatches.leaseUntil, now),
				isNull(musicSpotifyMatches.artworkUrl),
				force ? undefined : lte(musicSpotifyMatches.retryAt, now),
			),
		})
		.returning();
	return match ?? null;
}

export async function saveSpotifyMatch(
	trackKey: string,
	leaseId: string,
	search: MusicResult<string>,
	artwork: MusicResult<string>,
	now: number,
	database = db,
) {
	return database.transaction(async (transaction) => {
		const [match] = await transaction
			.update(musicSpotifyMatches)
			.set({
				spotifyUrl: search.data,
				artworkUrl: artwork.data,
				searchStatus: search.status,
				artworkStatus: artwork.status,
				issues: [...search.issues, ...artwork.issues],
				checkedAt: now,
				correlationId: leaseId,
				retryAt: now + MATCH_RETRY_DELAY,
				leaseId: null,
				leaseUntil: 0,
			})
			.where(
				and(
					eq(musicSpotifyMatches.trackKey, trackKey),
					eq(musicSpotifyMatches.leaseId, leaseId),
				),
			)
			.returning({ trackKey: musicSpotifyMatches.trackKey });

		if (!match) return null;
		const [updated] = await transaction
			.update(musicPlayback)
			.set({ revision: sql`${musicPlayback.revision} + 1`, delivery: 'pending' })
			.where(and(eq(musicPlayback.id, PLAYBACK_ID), eq(musicPlayback.trackKey, trackKey)))
			.returning({ revision: musicPlayback.revision });
		return updated?.revision ?? null;
	});
}
