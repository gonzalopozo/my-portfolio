import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	connection: vi.fn(),
	upgrade: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ connection: mocks.connection }));
vi.mock('@vercel/functions', () => ({ upgradeWebSocket: mocks.upgrade }));
vi.mock('@/lib/queries/music', () => ({ getMusicState: vi.fn() }));

import { GET } from '@/app/api/music/live/route';
import { FIXTURE_REDIS_TOKEN, FIXTURE_REDIS_URL, FIXTURE_WINDOWS_TOKEN } from '../fixtures/music';

const origin = 'https://www.gonzalopozo.dev';

afterEach(() => {
	vi.resetAllMocks();
	vi.unstubAllEnvs();
});

function enableMusic() {
	vi.stubEnv('PANO_WINDOWS_TOKEN', FIXTURE_WINDOWS_TOKEN);
	vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', FIXTURE_REDIS_TOKEN);
	vi.stubEnv('UPSTASH_REDIS_REST_URL', FIXTURE_REDIS_URL);
}

it('does not upgrade ordinary HTTP requests or sockets from a different origin', async () => {
	enableMusic();
	expect((await GET(new Request(`${origin}/api/music/live`))).status).toBe(426);
	expect(
		(
			await GET(
				new Request(`${origin}/api/music/live`, {
					headers: { Upgrade: 'websocket', Origin: 'https://other.example' },
				}),
			)
		).status,
	).toBe(403);
	expect(mocks.upgrade).not.toHaveBeenCalled();
});

it('upgrades the live connection at request time with a bounded message size', async () => {
	enableMusic();
	mocks.upgrade.mockResolvedValue(new Response(null, { status: 204 }));
	const response = await GET(
		new Request(`${origin}/api/music/live`, {
			headers: { Upgrade: 'websocket', Origin: origin },
		}),
	);
	expect(response.status).toBe(204);
	expect(mocks.upgrade).toHaveBeenCalledWith(expect.any(Function), { maxPayload: 1024 });
	expect(mocks.connection.mock.invocationCallOrder[0]).toBeLessThan(
		mocks.upgrade.mock.invocationCallOrder[0],
	);
});
