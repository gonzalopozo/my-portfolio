import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { afterEach, expect, it, vi } from 'vitest';
import { createMusicSocketHub } from '@/lib/music-socket';
import { EMPTY_MUSIC_STATE, type MusicPublicState } from '@/lib/music-public-state';

class FixtureSocket extends EventEmitter {
	OPEN = 1;
	readyState = 1;
	bufferedAmount = 0;
	send = vi.fn<(message: string) => void>();
	close = () => this.emit('close');
	terminate = this.close;
}

afterEach(() => vi.useRealTimers());

it('broadcasts committed revisions to separate socket hubs and coalesces duplicate reads', async () => {
	vi.useFakeTimers();
	const listeners = new Set<() => void>();
	let publicState: MusicPublicState = EMPTY_MUSIC_STATE;
	const subscribe = (changed: () => void) => {
		listeners.add(changed);
		return () => {
			listeners.delete(changed);
		};
	};
	const dependencies = { subscribe, read: async () => publicState };
	const first = new FixtureSocket();
	const second = new FixtureSocket();
	const firstSocket = createMusicSocketHub(dependencies)(first as unknown as WebSocket);
	const secondSocket = createMusicSocketHub(dependencies)(second as unknown as WebSocket);

	try {
		await vi.advanceTimersByTimeAsync(0);
		expect(first.send).toHaveBeenLastCalledWith(JSON.stringify(EMPTY_MUSIC_STATE));
		expect(second.send).toHaveBeenLastCalledWith(JSON.stringify(EMPTY_MUSIC_STATE));
		publicState = { ...publicState, revision: 1 };
		for (const listener of listeners) {
			listener();
			listener();
		}
		await vi.advanceTimersByTimeAsync(0);
		expect(first.send).toHaveBeenCalledTimes(2);
		expect(second.send).toHaveBeenLastCalledWith(JSON.stringify(publicState));

		// A publish can be lost after the database commits. Reconciliation reads it anyway.
		publicState = { ...publicState, revision: 2 };
		await vi.advanceTimersByTimeAsync(30_000);
		expect(first.send).toHaveBeenLastCalledWith(JSON.stringify(publicState));
		expect(second.send).toHaveBeenLastCalledWith(JSON.stringify(publicState));
	} finally {
		first.close();
		second.close();
		await Promise.all([firstSocket, secondSocket]);
	}
	expect(listeners.size).toBe(0);
});
