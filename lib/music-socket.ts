import type { WebSocket } from 'ws';
import type { MusicPublicState } from './music-public-state';

interface MusicSocketDependencies {
	read: () => Promise<MusicPublicState>;
	subscribe: (onChange: () => void, onError: () => void) => () => void;
	onError?: () => void;
}

const RECONCILE_INTERVAL = 30_000;
const RESUBSCRIBE_INTERVAL = 240_000;
const MAX_PENDING_BYTES = 64 * 1024;

export function createMusicSocketHub({ read, subscribe, onError }: MusicSocketDependencies) {
	const clients = new Set<WebSocket>();
	let unsubscribe: (() => void) | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let subscribedAt = 0;
	let reading = false;
	let readAgain = false;
	let latest: MusicPublicState | undefined;

	function send(socket: WebSocket, state: MusicPublicState) {
		if (socket.readyState !== socket.OPEN) return;
		if (socket.bufferedAmount > MAX_PENDING_BYTES) {
			socket.terminate();
			return;
		}
		socket.send(JSON.stringify(state));
	}

	async function refresh() {
		if (reading) {
			readAgain = true;
			return;
		}
		reading = true;
		try {
			const state = await read();
			if (clients.size && (!latest || state.revision > latest.revision)) {
				latest = state;
				for (const socket of clients) send(socket, state);
			}
		} catch {
			onError?.();
			if (!latest) for (const socket of clients) socket.close(1011);
		} finally {
			reading = false;
			if (readAgain) {
				readAgain = false;
				if (clients.size) void refresh();
			}
		}
	}

	function stopSubscription() {
		unsubscribe?.();
		unsubscribe = undefined;
	}

	function subscribeIfNeeded() {
		if (unsubscribe && Date.now() - subscribedAt < RESUBSCRIBE_INTERVAL) return;
		stopSubscription();
		try {
			unsubscribe = subscribe(
				() => {
					void refresh();
				},
				() => {
					stopSubscription();
					onError?.();
				},
			);
			subscribedAt = Date.now();
		} catch {
			onError?.();
		}
	}

	return function connect(socket: WebSocket) {
		return new Promise<void>((closed) => {
			clients.add(socket);
			socket.on('error', () => socket.terminate());
			socket.on('message', () => socket.close(1008));
			socket.once('close', () => {
				clients.delete(socket);
				if (!clients.size) {
					stopSubscription();
					clearInterval(timer);
					timer = undefined;
					latest = undefined;
				}
				closed();
			});
			if (!timer) {
				subscribeIfNeeded();
				timer = setInterval(() => {
					subscribeIfNeeded();
					void refresh();
				}, RECONCILE_INTERVAL);
				timer.unref();
			}
			if (latest) send(socket, latest);
			void refresh();
		});
	};
}
