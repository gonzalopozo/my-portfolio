import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { temporaryDatabase } from '../fixtures/database';
import {
	buildPanoTrack,
	buildPlayingNow,
	SPOTIFY_THUMBNAIL_URL,
	SPOTIFY_TRACK_URL,
} from '../fixtures/music';

vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: undefined }));

import {
	claimSpotifyMatch,
	readMusicRecord,
	savePlayback,
	saveSpotifyMatch,
} from '@/lib/music-store';
import { getPlaybackObservation } from '@/lib/pano-observation';

const start = 1_767_225_600_000;
let fixture: Awaited<ReturnType<typeof temporaryDatabase>>;
function liveAt(offset: number, track: string) {
	const observe = getPlaybackObservation(buildPlayingNow({ track_name: track }), start + offset);
	if (!observe) throw new Error('Invalid playing fixture.');
	return observe;
}

beforeEach(async () => {
	fixture = await temporaryDatabase(false);
});
afterEach(async () => {
	await fixture?.close();
});

describe('music persistence on a migrated database', () => {
	it('keeps new playback when an older device report or delayed scrobble arrives', async () => {
		const { db } = fixture;
		expect(await savePlayback(liveAt(1000, 'First song'), db)).toBe(1);
		expect(await savePlayback(liveAt(4000, 'Second song'), db)).toBe(2);
		expect(await savePlayback(liveAt(2000, 'Third song'), db)).toBeNull();
		const old = getPlaybackObservation(
			{
				listen_type: 'single',
				payload: [{ listened_at: (start + 1000) / 1000, track_metadata: buildPanoTrack() }],
			},
			start + 60_000,
		);
		if (!old) throw new Error('Invalid scrobble fixture.');
		expect(await savePlayback(old, db)).toBeNull();
		expect(await savePlayback(liveAt(4100, 'Second song'), db)).toBeNull();
		expect((await readMusicRecord(db))?.playback).toMatchObject({
			revision: 2,
			trackName: 'Second song',
			lastReceiptAt: start + 60_000,
			playingUntil: start + 263_000,
		});
	});

	it('keeps late artwork attached to its own track and leases matching only once', async () => {
		const { db } = fixture;
		const first = liveAt(1000, 'First song');
		const second = liveAt(2000, 'Second song');
		const search = { status: 'success', data: SPOTIFY_TRACK_URL, issues: [] } as const;
		const artwork = { status: 'success', data: SPOTIFY_THUMBNAIL_URL, issues: [] } as const;
		await savePlayback(first, db);
		expect(await claimSpotifyMatch(first.trackKey, 'first', start, false, db)).not.toBeNull();
		expect(await claimSpotifyMatch(first.trackKey, 'duplicate', start, true, db)).toBeNull();
		await savePlayback(second, db);
		expect(
			await saveSpotifyMatch(
				first.trackKey,
				'first',
				{ ...search, issues: [] },
				{ ...artwork, issues: [] },
				start,
				db,
			),
		).toBeNull();
		expect(await readMusicRecord(db)).toMatchObject({
			playback: { trackKey: second.trackKey },
			match: null,
		});
		expect(await savePlayback(liveAt(6000, 'First song'), db)).toBe(3);
		expect(await readMusicRecord(db)).toMatchObject({
			match: { artworkUrl: SPOTIFY_THUMBNAIL_URL },
		});
	});
});
