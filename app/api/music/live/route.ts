import { upgradeWebSocket } from '@vercel/functions';
import { connection } from 'next/server';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { isMusicRedisConfigured, subscribeToMusicRevisions } from '@/lib/music-redis';
import { createMusicSocketHub } from '@/lib/music-socket';
import { isPanoConfigured } from '@/lib/pano-playback';
import { getMusicState } from '@/lib/queries/music';
import { getMusicOrigins } from '@/lib/security/music-origin';

export const maxDuration = 300;

const connect = createMusicSocketHub({
	read: getMusicState,
	subscribe: subscribeToMusicRevisions,
	onError: () => {
		reportMusicIssues([
			{ integration: 'realtime', operation: 'subscribe', code: 'network-error' },
		]);
	},
});

export async function GET(request: Request) {
	await connection();
	if (!isPanoConfigured() || !isMusicRedisConfigured())
		return new Response(null, { status: 503 });
	if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
		return new Response(null, { status: 426, headers: { Upgrade: 'websocket' } });
	}
	const origin = request.headers.get('origin');
	if (!origin || !getMusicOrigins().includes(origin) || origin !== new URL(request.url).origin) {
		return new Response(null, { status: 403 });
	}

	return upgradeWebSocket(connect, { maxPayload: 1024 });
}
