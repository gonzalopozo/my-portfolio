import 'server-only';
import { randomUUID } from 'node:crypto';
import { cacheLife, cacheTag } from 'next/cache';
import { MUSIC_CACHE_TAG } from '@/lib/cache-tags';
import { getCoverArtArchiveResult } from '@/lib/cover-art-archive';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { fetchMusicJson } from '@/lib/music-request';
import type {
	MusicIntegration,
	MusicIntegrationStatus,
	MusicResult,
	MusicSnapshot,
} from '@/lib/music-status';
import { listenBrainzResponseSchema, type ListenBrainzListen } from '@/lib/schemas/music';
import { getSpotifyOEmbedResult } from '@/lib/spotify-oembed';
import { buildSpotifyTrackSearchUrl, validateSpotifyTrackUrl } from '@/lib/spotify-utils';
import type { Track } from '@/lib/types';

const skipped = { status: 'skipped', data: null, issues: [] } satisfies MusicResult<never>;
const playedAtFormatter = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	timeZone: 'UTC',
});

export async function getTrack(): Promise<Track | null> {
	return (await getMusicSnapshot()).track;
}

export async function getMusicSnapshot(): Promise<MusicSnapshot> {
	'use cache';
	cacheLife({ stale: 30, revalidate: 60, expire: 300 });
	cacheTag(MUSIC_CACHE_TAG);

	const username = process.env.LISTENBRAINZ_USERNAME?.trim();
	const [current, latest] = username
		? await Promise.all([
				getListen(username, 'listenbrainz-playing-now'),
				getListen(username, 'listenbrainz-history'),
			])
		: [
				{
					status: 'failed',
					data: null,
					issues: [
						{
							integration: 'listenbrainz-playing-now',
							operation: 'configuration',
							code: 'missing-configuration',
						},
					],
				} satisfies MusicResult<ListenBrainzListen>,
				skipped,
			];
	const integrations = [
		integrationStatus('listenbrainz-playing-now', current),
		integrationStatus('listenbrainz-history', latest),
	];
	const listen = current.data ?? latest.data;
	const track = listen
		? await buildTrack(listen, current.status === 'success', integrations)
		: null;
	const issues = integrations.flatMap((integration) => integration.issues);
	const correlationId = randomUUID();
	if (issues.length) reportMusicIssues(issues, correlationId);

	return {
		track,
		status: track
			? issues.length
				? 'degraded'
				: 'healthy'
			: issues.length
				? 'unavailable'
				: 'empty',
		checkedAt: new Date().toISOString(),
		correlationId,
		integrations,
	};
}

async function getListen(
	username: string,
	integration: 'listenbrainz-playing-now' | 'listenbrainz-history',
): Promise<MusicResult<ListenBrainzListen>> {
	const endpoint = integration === 'listenbrainz-playing-now' ? 'playing-now' : 'listens';
	const url = new URL(
		`https://api.listenbrainz.org/1/user/${encodeURIComponent(username.toWellFormed())}/${endpoint}`,
	);
	if (endpoint === 'listens') url.searchParams.set('count', '1');

	const result = await fetchMusicJson(url, integration, fetch, {
		'User-Agent': 'GonzaloPozoPortfolio/1.0 (https://gonzalopozo.dev)',
	});
	if (result.status !== 'success') return result;

	const response = listenBrainzResponseSchema.safeParse(result.data);
	if (!response.success) {
		return {
			status: 'failed',
			data: null,
			issues: [{ integration, operation: 'validation', code: 'invalid-response' }],
		};
	}

	const listen = response.data.payload.listens[0];
	return listen
		? { status: 'success', data: listen, issues: [] }
		: { status: 'empty', data: null, issues: [] };
}

async function buildTrack(
	listen: ListenBrainzListen,
	isOnline: boolean,
	integrations: MusicIntegrationStatus[],
): Promise<Track> {
	const metadata = listen.track_metadata;
	const trackName = metadata.track_name;
	const artistName = metadata.artist_name ?? null;
	const albumName = metadata.release_name ?? null;
	const mapping = metadata.mbid_mapping;
	const additional = metadata.additional_info;

	const candidates = [
		additional?.spotify_id,
		additional?.origin_url,
		...(mapping?.url_rels ?? []).map(({ url }) => url),
	];
	const exactSpotifyUrl = candidates
		.map((url) =>
			validateSpotifyTrackUrl(
				url?.replace(/^http:\/\/open\.spotify\.com\//, 'https://open.spotify.com/'),
			),
		)
		.find((url) => url !== null);
	const coverArt = await getCoverArtArchiveResult(
		mapping?.caa_release_mbid ?? mapping?.release_mbid ?? additional?.release_mbid,
	);
	const spotifyArtwork =
		!coverArt.data && exactSpotifyUrl ? await getSpotifyOEmbedResult(exactSpotifyUrl) : skipped;
	const playedAtUnix = isOnline ? null : (listen.listened_at ?? null);

	integrations.push(
		integrationStatus('cover-art-archive', coverArt),
		integrationStatus('spotify-artwork', spotifyArtwork),
	);

	return {
		isOnline,
		trackName,
		artistName,
		albumName,
		artworkUrl: coverArt.data ?? spotifyArtwork.data,
		spotifyUrl:
			exactSpotifyUrl ?? buildSpotifyTrackSearchUrl({ trackName, artistName, albumName }),
		spotifyArtworkUrl: spotifyArtwork.data,
		playedAtUnix,
		playedAtLabel: playedAtUnix === null ? null : playedAtFormatter.format(playedAtUnix * 1000),
	};
}

function integrationStatus(
	integration: MusicIntegration,
	{ status, issues }: MusicResult<unknown>,
): MusicIntegrationStatus {
	return { integration, status, issues };
}
