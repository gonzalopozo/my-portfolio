import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import {
	buildSpotifyTrackSearchUrl,
	validateSpotifyTrackUrl,
	type SpotifyTrackSearchInput,
} from '@/lib/spotify-utils';
import type { MusicIssue, MusicIssueCode, MusicResult } from '@/lib/music-status';
import type { z } from '@/lib/zod';
import { spotifySearchResultSchema } from '@/lib/schemas/music';

const SPOTIFY_SEARCH_SCRAPE_TIMEOUT_MS = 8_000;
const TRACK_ROW = '[data-testid="tracklist-row"] a[href*="/track/"]';
const SPOTIFY_BROWSER_CLEANUP_TIMEOUT_MS = 2_000;

type SpotifySearchScrapeResult = z.infer<typeof spotifySearchResultSchema>;

export interface SpotifyBrowserPage {
	bypassServiceWorker: () => Promise<void>;
	restrictRequests: () => Promise<void>;
	goto: (
		url: string,
		options?: { waitUntil?: 'domcontentloaded'; timeout?: number },
	) => Promise<unknown>;
	waitForSelector: (selector: string, options?: { timeout?: number }) => Promise<unknown>;
	evaluate: <T>(callback: () => T) => Promise<T>;
}

export interface SpotifyBrowser {
	newPage: () => Promise<SpotifyBrowserPage>;
	close: () => Promise<unknown>;
}

export interface SpotifyBrowserLauncher {
	launch: (options?: { headless?: boolean; timeout?: number }) => Promise<SpotifyBrowser>;
}

interface SpotifySearchScraperOptions {
	browserLauncher?: SpotifyBrowserLauncher;
	timeoutMs?: number;
}

export async function findExactSpotifyTrackResult(
	input: SpotifyTrackSearchInput,
	options: SpotifySearchScraperOptions = {},
): Promise<MusicResult<string>> {
	const searchUrl = buildSpotifyTrackSearchUrl(input);
	if (!searchUrl) return { status: 'skipped', data: null, issues: [] };

	const timeoutMs =
		typeof options.timeoutMs === 'number' &&
		Number.isFinite(options.timeoutMs) &&
		options.timeoutMs > 0
			? Math.min(options.timeoutMs, SPOTIFY_SEARCH_SCRAPE_TIMEOUT_MS)
			: SPOTIFY_SEARCH_SCRAPE_TIMEOUT_MS;
	let browser: SpotifyBrowser | null = null;
	let operation: MusicIssue['operation'] = 'dependency';
	let result: MusicResult<string> = { status: 'empty', data: null, issues: [] };

	try {
		const browserLauncher = options.browserLauncher ?? (await loadChromiumBrowserLauncher());
		if (!browserLauncher) {
			return failedScrape('dependency', 'browser-unavailable');
		}

		operation = 'launch';
		// Give launch its own timeout so the browser library can clean up a failed process.
		browser = await browserLauncher.launch({ headless: true, timeout: timeoutMs });
		const expiresAt = performance.now() + timeoutMs;
		const remaining = () => Math.max(1, Math.ceil(expiresAt - performance.now()));
		operation = 'page';
		const page = await withDeadline(browser.newPage(), remaining());
		operation = 'service-worker-bypass';
		await withDeadline(page.bypassServiceWorker(), remaining());
		operation = 'request-interception';
		await withDeadline(page.restrictRequests(), remaining());

		operation = 'navigation';
		const navigation = await page.goto(`${searchUrl}/tracks`, {
			waitUntil: 'domcontentloaded',
			timeout: remaining(),
		});
		if (
			navigation &&
			typeof navigation === 'object' &&
			'status' in navigation &&
			typeof navigation.status === 'function'
		) {
			const httpStatus: unknown = navigation.status();
			if (
				typeof httpStatus === 'number' &&
				Number.isInteger(httpStatus) &&
				httpStatus >= 400 &&
				httpStatus <= 599
			) {
				result = failedScrape('navigation', 'http-error');
				result.issues[0].httpStatus = httpStatus;
				return result;
			}
		}
		operation = 'extraction';
		// A selector timeout means the result page failed to load.
		await page.waitForSelector(TRACK_ROW, { timeout: remaining() });

		const renderedResult = await withDeadline(
			page.evaluate<SpotifySearchScrapeResult>(() => ({
				candidates: Array.from(document.querySelectorAll('[data-testid="tracklist-row"]'))
					.slice(0, 100)
					.flatMap((row) => {
						const track = row.querySelector<HTMLAnchorElement>('a[href*="/track/"]');
						if (!track) return [];
						return [
							{
								href: track.href,
								title: track.textContent?.trim() ?? '',
								artists: Array.from(row.querySelectorAll('a[href*="/artist/"]'))
									.slice(0, 25)
									.map((artist) => artist.textContent?.trim() ?? ''),
								album:
									row.querySelector('a[href*="/album/"]')?.textContent?.trim() ??
									null,
							},
						];
					}),
			})),
			remaining(),
		);
		const parsed = spotifySearchResultSchema.safeParse(renderedResult);
		if (!parsed.success) {
			result = failedScrape('validation', 'invalid-response');
		} else {
			const trackUrl = selectFirstValidatedSpotifyTrackUrl(input, parsed.data);
			result = trackUrl
				? { status: 'success', data: trackUrl, issues: [] }
				: { status: 'empty', data: null, issues: [] };
		}
	} catch (error) {
		unstable_rethrow(error);
		const browserErrorName = getBrowserErrorName(error);
		result = failedScrape(operation, scrapeFailureCode(operation, browserErrorName));
		if (browserErrorName) result.issues[0].browserErrorName = browserErrorName;
	} finally {
		if (browser) {
			try {
				await withDeadline(browser.close(), SPOTIFY_BROWSER_CLEANUP_TIMEOUT_MS);
			} catch {
				// Preserve both the original result and any earlier failure.
				result.issues.push({
					integration: 'spotify-search',
					operation: 'cleanup',
					code: 'browser-cleanup-failed',
				});
			}
		}
	}

	return result;
}

export function selectFirstValidatedSpotifyTrackUrl(
	input: SpotifyTrackSearchInput,
	result: SpotifySearchScrapeResult,
): string | null {
	const parsed = spotifySearchResultSchema.safeParse(result);
	if (!parsed.success) return null;
	const expectedTrack = normalizeName(input?.trackName);
	const expectedArtist = normalizeName(input?.artistName);
	const expectedAlbum = normalizeName(input?.albumName);
	if (!expectedTrack || !expectedArtist) return null;

	const matches = new Set<string>();
	for (const candidate of parsed.data.candidates) {
		const trackUrl = validateSpotifyTrackUrl(candidate.href)?.replace(/\/$/u, '');
		const artists = candidate.artists.map(normalizeName).filter(Boolean);
		const [primaryArtist] = artists;
		if (
			trackUrl &&
			normalizeName(candidate.title) === expectedTrack &&
			(artists.join(' ') === expectedArtist || primaryArtist === expectedArtist) &&
			(!expectedAlbum || normalizeName(candidate.album) === expectedAlbum)
		) {
			matches.add(trackUrl);
		}
	}
	return matches.size === 1 ? ([...matches][0] ?? null) : null;
}

async function loadChromiumBrowserLauncher(): Promise<SpotifyBrowserLauncher | null> {
	if (process.env.VERCEL !== '1' || process.platform !== 'linux') return null;
	const { createSpotifyBrowserLauncher } = await import('@/lib/spotify-search-browser');
	return createSpotifyBrowserLauncher();
}

function failedScrape(
	operation: MusicIssue['operation'],
	code: MusicIssueCode,
): MusicResult<string> {
	return {
		status: 'failed',
		data: null,
		issues: [{ integration: 'spotify-search', operation, code }],
	};
}

function scrapeFailureCode(
	operation: MusicIssue['operation'],
	browserErrorName: MusicIssue['browserErrorName'],
): MusicIssueCode {
	if (operation === 'dependency') return 'browser-unavailable';
	if (operation === 'launch') return 'browser-launch-failed';
	if (browserErrorName === 'TimeoutError') return 'timeout';
	if (operation === 'page') return 'browser-page-failed';
	if (operation === 'service-worker-bypass') return 'browser-service-worker-bypass-failed';
	if (operation === 'request-interception') return 'browser-request-interception-failed';
	if (operation === 'navigation') return 'browser-navigation-failed';
	return 'browser-extraction-failed';
}

function getBrowserErrorName(error: unknown): MusicIssue['browserErrorName'] {
	if (!(error instanceof Error)) return undefined;
	const { name } = error;
	switch (name) {
		case 'Error':
		case 'ProtocolError':
		case 'TargetCloseError':
		case 'TimeoutError':
		case 'TypeError':
		case 'UnsupportedOperation':
			return name;
		default:
			return undefined;
	}
}

/** Closing the browser cancels work that outlives a page-operation deadline. */
async function withDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					const error = new Error('Music operation deadline exceeded.');
					error.name = 'TimeoutError';
					reject(error);
				}, timeoutMs);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

function normalizeName(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value
		.normalize('NFKC')
		.toLowerCase()
		.replace(/['’]/gu, '')
		.replace(/&/gu, ' and ')
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
		.trim();
}
