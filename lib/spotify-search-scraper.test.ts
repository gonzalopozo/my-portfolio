import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
	findExactSpotifyTrackResult,
	selectFirstValidatedSpotifyTrackUrl,
	type SpotifyBrowser,
	type SpotifyBrowserLauncher,
	type SpotifyBrowserPage,
} from '@/lib/spotify-search-scraper';

const exactUrl = 'https://open.spotify.com/track/3hVaK0zn3sVWWY8TvN1Te5';
const searchInput = {
	trackName: 'Cuando Calienta El Sol',
	artistName: 'Luis Miguel',
	albumName: 'Soy Como Quiero Ser',
};
const candidate = {
	href: exactUrl,
	title: searchInput.trackName,
	artists: [searchInput.artistName],
	album: searchInput.albumName,
};

describe('selectFirstValidatedSpotifyTrackUrl', () => {
	it('accepts a unique row with matching title, artist and release and normalizes its link', () => {
		const other = {
			...candidate,
			href: 'https://open.spotify.com/track/other',
			artists: ['Other Artist'],
		};
		const localized = { ...candidate, href: exactUrl.replace('/track/', '/intl-es/track/') };
		expect(
			selectFirstValidatedSpotifyTrackUrl(searchInput, { candidates: [other, localized] }),
		).toBe(exactUrl);
	});

	it.each([
		{ ...candidate, title: 'Cuando Calienta El Sol - Remastered' },
		{ ...candidate, album: 'Different release' },
		{ ...candidate, artists: ['Different Artist'] },
		{ ...candidate, href: 'https://other.example/track/3hVaK0zn3sVWWY8TvN1Te5' },
	])('rejects a row with conflicting metadata or an invalid URL', (row) => {
		expect(selectFirstValidatedSpotifyTrackUrl(searchInput, { candidates: [row] })).toBeNull();
	});

	it('rejects ambiguity between distinct Spotify IDs', () => {
		expect(
			selectFirstValidatedSpotifyTrackUrl(searchInput, {
				candidates: [
					candidate,
					{ ...candidate, href: 'https://open.spotify.com/track/other' },
				],
			}),
		).toBeNull();
	});
});

function createBrowser() {
	const renderedResult = { candidates: [candidate] };
	const page: SpotifyBrowserPage = {
		bypassServiceWorker: vi.fn(async () => undefined),
		restrictRequests: vi.fn(async () => undefined),
		goto: vi.fn(async () => undefined),
		waitForSelector: vi.fn(async () => undefined),
		evaluate: async <T>() => renderedResult as T,
	};
	vi.spyOn(page, 'evaluate');
	const browser: SpotifyBrowser = {
		newPage: vi.fn(async () => page),
		close: vi.fn(async () => undefined),
	};
	const browserLauncher: SpotifyBrowserLauncher = {
		launch: vi.fn(async () => browser),
	};
	return { page, browser, browserLauncher };
}

it('opens Spotify track search, resolves its exact row, and closes the browser', async () => {
	const { page, browser, browserLauncher } = createBrowser();
	await expect(findExactSpotifyTrackResult(searchInput, { browserLauncher })).resolves.toEqual({
		status: 'success',
		data: exactUrl,
		issues: [],
	});
	expect(page.goto).toHaveBeenCalledWith(
		'https://open.spotify.com/search/Cuando%20Calienta%20El%20Sol%20Luis%20Miguel%20Soy%20Como%20Quiero%20Ser/tracks',
		expect.objectContaining({ waitUntil: 'domcontentloaded' }),
	);
	expect(browser.close).toHaveBeenCalledOnce();
});

describe('scraper failure diagnostics', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it('skips enrichment when artist metadata is absent', async () => {
		const { browserLauncher } = createBrowser();
		const result = await findExactSpotifyTrackResult(
			{ ...searchInput, artistName: null },
			{ browserLauncher },
		);
		expect(result).toEqual({ status: 'skipped', data: null, issues: [] });
		expect(browserLauncher.launch).not.toHaveBeenCalled();
	});

	it('reports unavailable browser dependencies', async () => {
		vi.stubEnv('VERCEL', undefined);
		const result = await findExactSpotifyTrackResult(searchInput);
		expect(result.issues[0]).toMatchObject({
			operation: 'dependency',
			code: 'browser-unavailable',
		});
	});

	it('reports launch failures without passing raw browser errors through', async () => {
		const { browserLauncher } = createBrowser();
		vi.mocked(browserLauncher.launch).mockRejectedValue(new Error('sensitive launch detail'));
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.issues[0].code).toBe('browser-launch-failed');
		expect(JSON.stringify(result)).not.toContain('sensitive launch detail');
		expect(browserLauncher.launch).toHaveBeenCalledWith({ headless: true, timeout: 8000 });
	});

	it.each(['goto', 'evaluate'] as const)(
		'closes the browser after a failed %s',
		async (operation) => {
			const { browserLauncher, browser, page } = createBrowser();
			vi.mocked(page[operation]).mockRejectedValue(new Error('scrape failed'));
			const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
			expect(result.status).toBe('failed');
			expect(result.issues[0].code).toBe(
				operation === 'goto' ? 'browser-navigation-failed' : 'browser-extraction-failed',
			);
			expect(browser.close).toHaveBeenCalledOnce();
		},
	);

	it('treats selector timeouts as a failed scrape, not a valid no-match result', async () => {
		const { browserLauncher, page } = createBrowser();
		const error = new Error('timeout');
		error.name = 'TimeoutError';
		vi.mocked(page.waitForSelector).mockRejectedValue(error);
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.status).toBe('failed');
		expect(result.issues[0].code).toBe('timeout');
	});

	it('keeps a validated link when closing the browser fails', async () => {
		const { browserLauncher, browser } = createBrowser();
		vi.mocked(browser.close).mockRejectedValue(new Error('cleanup failed'));
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.status).toBe('success');
		expect(result.data).toBe(exactUrl);
		expect(result.issues[0].code).toBe('browser-cleanup-failed');
	});

	it('reports both the extraction and cleanup failure', async () => {
		const { browserLauncher, browser, page } = createBrowser();
		vi.mocked(page.evaluate).mockRejectedValue(new Error('extraction failed'));
		vi.mocked(browser.close).mockRejectedValue(new Error('cleanup failed'));
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.issues.map(({ code }) => code)).toEqual([
			'browser-extraction-failed',
			'browser-cleanup-failed',
		]);
	});

	it('bounds cleanup time and still returns a successful result', async () => {
		vi.useFakeTimers();
		const { browserLauncher, browser } = createBrowser();
		vi.mocked(browser.close).mockImplementation(() => new Promise(() => {}));
		const pending = findExactSpotifyTrackResult(searchInput, { browserLauncher });
		await vi.advanceTimersByTimeAsync(2000);
		const result = await pending;
		expect(result.data).toBe(exactUrl);
		expect(result.issues[0].code).toBe('browser-cleanup-failed');
	});

	it('bounds extraction time and attempts cleanup', async () => {
		vi.useFakeTimers();
		const { browserLauncher, browser, page } = createBrowser();
		vi.mocked(page.evaluate).mockImplementation(() => new Promise(() => {}));
		const pending = findExactSpotifyTrackResult(searchInput, {
			browserLauncher,
			timeoutMs: 10,
		});
		await vi.advanceTimersByTimeAsync(10);
		const result = await pending;
		expect(result.issues[0].code).toBe('timeout');
		expect(browser.close).toHaveBeenCalledOnce();
	});

	it('reports the request interception step if it reaches the browser deadline', async () => {
		vi.useFakeTimers();
		const { browserLauncher, browser, page } = createBrowser();
		vi.mocked(page.restrictRequests).mockImplementation(() => new Promise(() => {}));
		const pending = findExactSpotifyTrackResult(searchInput, {
			browserLauncher,
			timeoutMs: 10,
		});
		await vi.advanceTimersByTimeAsync(10);
		const result = await pending;
		expect(result.issues).toEqual([
			{
				integration: 'spotify-search',
				operation: 'request-interception',
				code: 'timeout',
				browserErrorName: 'TimeoutError',
			},
		]);
		expect(page.goto).not.toHaveBeenCalled();
		expect(browser.close).toHaveBeenCalledOnce();
	});

	it('distinguishes a valid title mismatch from scraper failure', async () => {
		const { browserLauncher, page } = createBrowser();
		vi.mocked(page.evaluate).mockResolvedValue({ candidates: [] });
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result).toEqual({ status: 'empty', data: null, issues: [] });
	});
});

describe('scraper HTTP and page failures', () => {
	it('reports HTTP rejection and cleans up without attempting extraction', async () => {
		const { browserLauncher, browser, page } = createBrowser();
		vi.mocked(page.goto).mockResolvedValue({ status: () => 403 });
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.issues[0]).toMatchObject({ code: 'http-error', httpStatus: 403 });
		expect(page.evaluate).not.toHaveBeenCalled();
		expect(browser.close).toHaveBeenCalledOnce();
	});

	it('reports page creation failures and closes the launched browser', async () => {
		const { browserLauncher, browser, page } = createBrowser();
		const error = new Error('sensitive page failure details');
		error.name = 'TargetCloseError';
		vi.mocked(browser.newPage).mockRejectedValue(error);
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.issues).toEqual([
			{
				integration: 'spotify-search',
				operation: 'page',
				code: 'browser-page-failed',
				browserErrorName: 'TargetCloseError',
			},
		]);
		expect(page.bypassServiceWorker).not.toHaveBeenCalled();
		expect(browser.close).toHaveBeenCalledOnce();
	});

	it.each([
		{
			method: 'bypassServiceWorker',
			operation: 'service-worker-bypass',
			code: 'browser-service-worker-bypass-failed',
		},
		{
			method: 'restrictRequests',
			operation: 'request-interception',
			code: 'browser-request-interception-failed',
		},
	] as const)(
		'reports a $operation failure before navigation',
		async ({ method, operation, code }) => {
			const { browserLauncher, browser, page } = createBrowser();
			const error = new Error('sensitive browser setup details');
			error.name = 'unrecognized error name';
			vi.mocked(page[method]).mockRejectedValue(error);
			const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
			expect(result).toEqual({
				status: 'failed',
				data: null,
				issues: [{ integration: 'spotify-search', operation, code }],
			});
			expect(page.goto).not.toHaveBeenCalled();
			expect(browser.close).toHaveBeenCalledOnce();
		},
	);

	it('reports malformed extracted data rather than a legitimate no-match outcome', async () => {
		const { browserLauncher, page } = createBrowser();
		vi.mocked(page.evaluate).mockResolvedValue({ candidates: null });
		const result = await findExactSpotifyTrackResult(searchInput, { browserLauncher });
		expect(result.status).toBe('failed');
		expect(result.issues[0].code).toBe('invalid-response');
	});
});
