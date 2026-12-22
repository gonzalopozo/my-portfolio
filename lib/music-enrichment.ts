import 'server-only';

import { randomUUID } from 'node:crypto';
import { deliverMusicRevision } from '@/lib/music-delivery';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import type { MusicResult } from '@/lib/music-status';
import { claimSpotifyMatch, readMusicRecord, saveSpotifyMatch } from '@/lib/music-store';
import { getSpotifyOEmbedResult } from '@/lib/spotify-oembed';
import { findExactSpotifyTrackResult } from '@/lib/spotify-search-scraper';
import { validateSpotifyTrackUrl } from '@/lib/spotify-utils';

export async function enrichCurrentMusic(trackKey?: string, force = false) {
	const record = await readMusicRecord();
	if (!record || (trackKey && record.playback.trackKey !== trackKey)) return;
	const playback = record.playback;
	const attempt = randomUUID();
	const match = await claimSpotifyMatch(playback.trackKey, attempt, Date.now(), force);
	if (!match) return;

	const cachedUrl = validateSpotifyTrackUrl(match.spotifyUrl);
	const search: MusicResult<string> = cachedUrl
		? { status: 'success', data: cachedUrl, issues: [] }
		: await findExactSpotifyTrackResult(playback);
	const artwork: MusicResult<string> = search.data
		? await getSpotifyOEmbedResult(search.data)
		: { status: 'skipped', data: null, issues: [] };

	reportMusicIssues([...search.issues, ...artwork.issues], attempt);
	const revision = await saveSpotifyMatch(
		playback.trackKey,
		attempt,
		search,
		artwork,
		Date.now(),
	);
	if (revision !== null) await deliverMusicRevision(revision);
}
