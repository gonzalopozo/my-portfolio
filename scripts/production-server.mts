import next from 'next';
import { createServer } from 'node:https';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { subscribeToMusicRevisions } from '../lib/music-redis';
import { createMusicSocketHub } from '../lib/music-socket';
import { isMusicPublicState } from '../lib/music-public-state';

const directory = resolve(process.env.TEST_FIXTURE_DIRECTORY ?? '');
if (
	process.env.PORTFOLIO_TEST_BUILD !== 'true' ||
	process.env.APP_ENV !== 'test' ||
	process.env.VERCEL ||
	!directory.startsWith(`${resolve('.ci')}/database-`)
)
	throw new Error('HTTPS harness requires isolated production test fixtures.');

// Next's cache handlers mix wall-clock and performance epoch timestamps. Keep those
// epochs aligned in this synthetic process when the host clock steps (for example NTP).
const wallNow = Date.now.bind(Date);
const monotonicNow = performance.now.bind(performance);
Object.defineProperty(performance, 'timeOrigin', {
	configurable: true,
	get: () => wallNow() - monotonicNow(),
});
// Same isolated production output, with the real TLS origin supplied to Next's request adapter.
const application = next({ dev: false, hostname: 'localhost', port: 3443 });
await application.prepare();
const handler = application.getRequestHandler();
const server = createServer(
	{ key: await readFile(`${directory}/key.pem`), cert: await readFile(`${directory}/cert.pem`) },
	(request, response) => {
		request.headers['x-forwarded-proto'] = 'https';
		void handler(request, response).catch(() => {
			response.statusCode = 500;
			response.end('Internal Server Error');
		});
	},
);
// The isolated server uses the same socket protocol with a loopback snapshot read.
const origin = 'https://localhost:3443';
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const connectMusic = createMusicSocketHub({
	subscribe: subscribeToMusicRevisions,
	read: async () => {
		const response = await fetch(`${origin}/api/music`, { signal: AbortSignal.timeout(5000) });
		const state: unknown = await response.json();
		if (!response.ok || !isMusicPublicState(state))
			throw new Error('Invalid music fixture state.');
		return state;
	},
});
server.on('upgrade', (request, socket, head) => {
	if (request.url !== '/api/music/live' || request.headers.origin !== origin) {
		socket.destroy();
		return;
	}
	sockets.handleUpgrade(request, socket, head, (client) => {
		void connectMusic(client);
	});
});

// Close failed connections so browsers can retry interrupted asset requests.
server.on('clientError', (_error, socket) => {
	socket.destroy();
});
server.listen(3443, 'localhost');

async function close() {
	for (const client of sockets.clients) client.terminate();
	sockets.close();
	server.closeAllConnections();
	server.close();
	await application.close();
}
process.once('SIGTERM', () => {
	void close();
});
process.once('SIGINT', () => {
	void close();
});
