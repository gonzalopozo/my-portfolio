import { isMusicPublicState, type MusicPublicState } from '@/lib/music-public-state';

const FALLBACK_INTERVAL = 10_000;
const SNAPSHOT_DEADLINE = 5000;

export function subscribeToLiveMusic(
	realtime: boolean,
	onState: (snapshot: MusicPublicState) => void,
) {
	let socket: WebSocket | undefined;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let deadline: ReturnType<typeof setTimeout> | undefined;
	let polling: ReturnType<typeof setInterval> | undefined;
	let request: AbortController | undefined;
	let reconnectDelay = 1000;

	function accept(snapshot: unknown) {
		if (!isMusicPublicState(snapshot)) return false;
		onState(snapshot);
		return true;
	}

	async function readSnapshot() {
		if (request) return;
		const controller = new AbortController();
		request = controller;
		try {
			const response = await fetch('/api/music', {
				cache: 'no-store',
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(SNAPSHOT_DEADLINE),
				]),
			});
			if (response.ok) {
				const snapshot: unknown = await response.json();
				if (!controller.signal.aborted) accept(snapshot);
			}
		} catch {
			// Keep the last track visible while the connection recovers.
		} finally {
			if (request === controller) request = undefined;
		}
	}

	function startPolling() {
		if (polling) return;
		void readSnapshot();
		polling = setInterval(() => {
			void readSnapshot();
		}, FALLBACK_INTERVAL);
	}

	function stopPolling() {
		clearInterval(polling);
		polling = undefined;
		request?.abort();
		request = undefined;
	}

	function retryConnection() {
		startPolling();
		retry = setTimeout(connect, reconnectDelay);
		reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
	}

	function connect() {
		if (!realtime) {
			startPolling();
			return;
		}
		const url = new URL('/api/music/live', window.location.href);
		url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
		let connection: WebSocket;
		try {
			connection = new WebSocket(url);
		} catch {
			retryConnection();
			return;
		}
		socket = connection;
		deadline = setTimeout(() => connection.close(), SNAPSHOT_DEADLINE);
		connection.addEventListener('message', ({ data }) => {
			if (socket !== connection || typeof data !== 'string' || data.length > 8192) return;
			try {
				if (!accept(JSON.parse(data) as unknown)) return;
				clearTimeout(deadline);
				stopPolling();
				reconnectDelay = 1000;
			} catch {
				// A malformed frame cannot replace the last valid snapshot.
			}
		});
		connection.addEventListener('close', () => {
			if (socket !== connection) return;
			socket = undefined;
			clearTimeout(deadline);
			retryConnection();
		});
		connection.addEventListener('error', () => connection.close());
	}

	function stop() {
		const connection = socket;
		socket = undefined;
		connection?.close();
		clearTimeout(retry);
		clearTimeout(deadline);
		stopPolling();
	}

	function updateVisibility() {
		stop();
		if (document.visibilityState === 'visible') connect();
	}

	updateVisibility();
	document.addEventListener('visibilitychange', updateVisibility);
	return () => {
		document.removeEventListener('visibilitychange', updateVisibility);
		stop();
	};
}
