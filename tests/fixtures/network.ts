import { appendFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { passthrough } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { createNetworkServer } from './network-server';
import {
	buildSpotifyArtwork,
	FIXTURE_REDIS_TOKEN,
	FIXTURE_REDIS_URL,
	SECOND_SPOTIFY_THUMBNAIL_URL,
	SECOND_SPOTIFY_TRACK_URL,
	SPOTIFY_ARTWORK_ENDPOINT,
	SPOTIFY_THUMBNAIL_URL,
	SPOTIFY_TRACK_URL,
} from './music';
import { readFixture } from './blob';
import { ogImageFixture } from './og-image';

/** Only the harness preloads this module; deployed Next.js code never imports MSW. */
export function startFixtureNetwork() {
	const directory = resolve(process.env.TEST_FIXTURE_DIRECTORY ?? '');
	if (
		process.env.APP_ENV !== 'test' ||
		process.env.PORTFOLIO_TEST_BUILD !== 'true' ||
		process.env.VERCEL ||
		!directory.startsWith(`${resolve('.ci')}/database-`) ||
		!['build', 'runtime'].includes(process.env.TEST_NETWORK_PHASE ?? '')
	) {
		throw new Error('Offline fixtures require an isolated production harness.');
	}

	const subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
	const encoder = new TextEncoder();
	const server = createNetworkServer(
		[
			http.all(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//, () => passthrough()),
			http.get('https://fixture.public.blob.vercel-storage.com/*', ({ request }) =>
				readFixture(new URL(request.url)),
			),
			http.get('https://example.com/ci-og-page', ({ request }) =>
				ogImageFixture(new URL(request.url)),
			),
			http.get('https://example.com/ci-og.png', ({ request }) =>
				ogImageFixture(new URL(request.url)),
			),
			http.get(SPOTIFY_ARTWORK_ENDPOINT, async ({ request }) => {
				const track = new URL(request.url).searchParams.get('url');
				const scenario = (await readFile(`${directory}/music.txt`, 'utf8')).trim();
				if (scenario === 'failure') return new HttpResponse(null, { status: 503 });
				if (scenario !== 'artwork') throw new Error('Unknown music fixture scenario.');
				if (track === SPOTIFY_TRACK_URL) return HttpResponse.json(buildSpotifyArtwork());
				if (track === SECOND_SPOTIFY_TRACK_URL) {
					return HttpResponse.json(
						buildSpotifyArtwork({ thumbnail_url: SECOND_SPOTIFY_THUMBNAIL_URL }),
					);
				}
				return new HttpResponse(null, { status: 404 });
			}),
			...[SPOTIFY_THUMBNAIL_URL, SECOND_SPOTIFY_THUMBNAIL_URL].map((image) =>
				http.get(image, () => ogImageFixture(new URL('https://example.com/ci-og.png'), 64)),
			),
			http.post(`${FIXTURE_REDIS_URL}/subscribe/:channel`, ({ request, params }) => {
				const channel = params.channel;
				if (
					request.headers.get('authorization') !== `Bearer ${FIXTURE_REDIS_TOKEN}` ||
					channel !== 'portfolio:music:v1:preview'
				) {
					return HttpResponse.json(
						{ error: 'Invalid synthetic subscription.' },
						{ status: 403 },
					);
				}
				let subscriber: ReadableStreamDefaultController<Uint8Array>;
				const stream = new ReadableStream<Uint8Array>({
					start(controller) {
						subscriber = controller;
						subscribers.add(controller);
						controller.enqueue(encoder.encode(`data: subscribe,${channel},1\n\n`));
						request.signal.addEventListener(
							'abort',
							() => {
								if (subscribers.delete(controller)) controller.close();
							},
							{ once: true },
						);
					},
					cancel() {
						subscribers.delete(subscriber);
					},
				});
				return new HttpResponse(stream, {
					headers: { 'Content-Type': 'text/event-stream' },
				});
			}),
			http.post(FIXTURE_REDIS_URL, async ({ request }) => {
				const command: unknown = await request.json();
				if (
					request.headers.get('authorization') !== `Bearer ${FIXTURE_REDIS_TOKEN}` ||
					!Array.isArray(command) ||
					command[0] !== 'publish' ||
					command[1] !== 'portfolio:music:v1:preview' ||
					!/^\d+$/.test(String(command[2]))
				) {
					return HttpResponse.json(
						{ error: 'Invalid synthetic publish.' },
						{ status: 400 },
					);
				}
				const message = encoder.encode(`data: message,${command[1]},${command[2]}\n\n`);
				for (const subscriber of subscribers) subscriber.enqueue(message);
				return HttpResponse.json({ result: subscribers.size });
			}),
			...(process.env.TEST_NETWORK_PHASE === 'build'
				? [http.get(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, () => passthrough())]
				: []),
		],
		(destination) => {
			// Synchronous append survives a caught request error or worker exit.
			appendFileSync(`${directory}/network-failures.txt`, `${destination}\n`);
		},
	);
	server.listen({ onUnhandledFrame: 'error' });
	return server;
}
