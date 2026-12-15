import { Redis } from '@upstash/redis';

function redisConfiguration() {
	const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
	const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
	if (!url || !token) return null;
	return {
		url,
		token,
		retry: false as const,
		enableAutoPipelining: false,
		cache: 'no-store' as const,
	};
}

function musicChannel() {
	const environment = process.env.VERCEL_ENV ?? process.env.APP_ENV;
	const scope = environment === 'production' || environment === 'preview' ? environment : 'local';
	return `portfolio:music:v1:${scope}`;
}

export function isMusicRedisConfigured(): boolean {
	return redisConfiguration() !== null;
}

export async function publishMusicRevision(revision: number): Promise<'success' | 'skipped'> {
	const configuration = redisConfiguration();
	if (!configuration) return 'skipped';
	const redis = new Redis({ ...configuration, signal: () => AbortSignal.timeout(1500) });
	const subscribers = await redis.publish(musicChannel(), revision);
	if (!Number.isInteger(subscribers)) throw new Error('Invalid Redis publish acknowledgement.');
	return 'success';
}

export function subscribeToMusicRevisions(onChange: () => void, onError: () => void): () => void {
	const configuration = redisConfiguration();
	if (!configuration) throw new Error('Missing Redis configuration.');
	const channel = musicChannel();
	const subscriber = new Redis(configuration).subscribe<number>(channel);
	// A snapshot after subscription acknowledgement covers changes during the handshake.
	subscriber.on('subscribe', onChange);
	subscriber.on('message', ({ message, channel: receivedChannel }) => {
		if (receivedChannel === channel && Number.isSafeInteger(message) && message > 0) onChange();
	});
	subscriber.on('error', onError);
	return () => {
		void subscriber.unsubscribe();
	};
}
