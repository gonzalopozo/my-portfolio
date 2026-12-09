// cspell:ignore requestfinished requestfailed
import { setTimeout as delay } from 'node:timers/promises';
import type { Page, Request } from '@playwright/test';

export const PUBLIC_FIRST_SCREEN_LIMIT_BYTES = 550_000;
export const publicDesktop = {
	viewport: { width: 1920, height: 1080 },
	deviceScaleFactor: 1,
	colorScheme: 'light',
} as const;

interface PageMetrics {
	lcpMs: number | null;
	cls: number;
}

type MeasuredWindow = Window & { portfolioPageMetrics?: PageMetrics };

async function observeFirstScreen(page: Page, includeMap: boolean) {
	await page.addInitScript((measureMap) => {
		if (!measureMap) {
			// Hold only the map observer. Native image discovery and other requests run as usual.
			const observe = IntersectionObserver.prototype.observe;
			IntersectionObserver.prototype.observe = function (element: Element) {
				if (!element.matches('[data-location-map]')) observe.call(this, element);
			};
		}

		const metrics: PageMetrics = { lcpMs: null, cls: 0 };
		Object.defineProperty(window, 'portfolioPageMetrics', { value: metrics });
		new PerformanceObserver((entries) => {
			for (const entry of entries.getEntries()) metrics.lcpMs = entry.startTime;
		}).observe({ type: 'largest-contentful-paint', buffered: true });

		let firstShift = Number.NEGATIVE_INFINITY;
		let lastShift = Number.NEGATIVE_INFINITY;
		let sessionValue = 0;
		new PerformanceObserver((entries) => {
			for (const entry of entries.getEntries()) {
				const shift = entry as PerformanceEntry & {
					hadRecentInput: boolean;
					value: number;
				};
				if (shift.hadRecentInput) continue;
				if (shift.startTime - lastShift >= 1000 || shift.startTime - firstShift >= 5000) {
					firstShift = shift.startTime;
					sessionValue = 0;
				}
				lastShift = shift.startTime;
				sessionValue += shift.value;
				metrics.cls = Math.max(metrics.cls, sessionValue);
			}
		}).observe({ type: 'layout-shift', buffered: true });
	}, includeMap);
}

/** Count transferred response bytes, including data embedded in HTML, in a fresh context. */
export async function measurePublicPage(page: Page, url: string, includeMap: boolean) {
	await observeFirstScreen(page, includeMap);
	const context = page.context();
	const pending = new Set<Request>();
	const completed: Request[] = [];
	let lastActivity = performance.now();
	const onRequest = (request: Request) => {
		if (!/^https?:/.test(request.url())) return;
		pending.add(request);
		lastActivity = performance.now();
	};
	const onFinished = (request: Request) => {
		if (!pending.delete(request)) return;
		completed.push(request);
		lastActivity = performance.now();
	};
	const onFailed = (request: Request) => {
		if (pending.delete(request)) lastActivity = performance.now();
	};
	context.on('request', onRequest);
	context.on('requestfinished', onFinished);
	context.on('requestfailed', onFailed);
	try {
		const response = await page.goto(url, { waitUntil: 'load', timeout: 15_000 });
		if (!response?.ok()) throw new Error('Public homepage navigation failed.');
		await page.waitForFunction(
			() =>
				document.querySelector('[data-portfolio-grid]')?.getAttribute('data-grid-ready') ===
					'true' &&
				Array.from(document.images).every((image) => {
					const box = image.getBoundingClientRect();
					const visible =
						box.width > 0 &&
						box.height > 0 &&
						box.bottom > 0 &&
						box.top < innerHeight &&
						getComputedStyle(image).visibility !== 'hidden';
					return !visible || (image.complete && image.naturalWidth > 0);
				}),
			undefined,
			{ timeout: 15_000 },
		);
		if (includeMap) {
			await page.waitForFunction(
				() => {
					const state = document
						.querySelector('[data-location-map]')
						?.getAttribute('data-map-state');
					return state === 'ready' || state === 'fallback';
				},
				undefined,
				{ timeout: 15_000 },
			);
		}

		const deadline = performance.now() + 10_000;
		while (pending.size || performance.now() - lastActivity < 500) {
			if (performance.now() > deadline)
				throw new Error('The public transfer did not settle.');
			await delay(50);
		}
		const responses = await Promise.all(
			completed.map(async (request) => {
				const { responseBodySize, responseHeadersSize } = await request.sizes();
				return {
					type: request.resourceType(),
					bytes: responseBodySize + responseHeadersSize,
				};
			}),
		);
		const byType: Record<string, number> = {};
		for (const { type, bytes } of responses) {
			byType[type] = (byType[type] ?? 0) + bytes;
		}
		const metrics = await page.evaluate(() => {
			const navigation = performance.getEntriesByType('navigation')[0];
			const metrics = (window as MeasuredWindow).portfolioPageMetrics;
			if (!metrics) throw new Error('Public metrics were not initialized.');
			return {
				...metrics,
				timeToFirstByteMs:
					navigation instanceof PerformanceNavigationTiming
						? navigation.responseStart
						: null,
				mapState: document
					.querySelector('[data-location-map]')
					?.getAttribute('data-map-state'),
			};
		});
		return {
			bytes: responses.reduce((sum, response) => sum + response.bytes, 0),
			requests: responses.length,
			byType,
			...metrics,
		};
	} finally {
		context.off('request', onRequest);
		context.off('requestfinished', onFinished);
		context.off('requestfailed', onFailed);
	}
}
