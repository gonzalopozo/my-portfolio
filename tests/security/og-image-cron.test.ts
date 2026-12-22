import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
	reconcile: vi.fn(),
	reconcileLogos: vi.fn(),
	backfill: vi.fn(),
	revalidatePath: vi.fn(),
	revalidateTag: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/og-image/store', () => ({ reconcileProjectImages: mocks.reconcile }));
vi.mock('@/lib/experience-logo', () => ({ reconcileExperienceLogos: mocks.reconcileLogos }));
vi.mock('@/lib/og-image/backfill', () => ({ backfillProjectImageBatch: mocks.backfill }));
vi.mock('next/cache', () => ({
	revalidateTag: mocks.revalidateTag,
	revalidatePath: mocks.revalidatePath,
}));
import { GET, POST } from '@/app/api/cron/og-images/route';
import { PUBLIC_PROJECTS_CACHE_TAG } from '@/lib/cache-tags';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	mocks.reconcile.mockReset();
	mocks.reconcileLogos.mockReset();
	mocks.backfill.mockReset();
	mocks.revalidatePath.mockReset();
	mocks.revalidateTag.mockReset();
});

describe('OG preview backfill operator route', () => {
	const secret = 'synthetic-cron-secret';
	function post(query = '', authorization = `Bearer ${secret}`) {
		return POST(
			new Request(`https://example.test/api/cron/og-images${query}`, {
				method: 'POST',
				headers: { authorization },
			}),
		);
	}

	it('rejects unauthorized and malformed requests before reading data', async () => {
		vi.stubEnv('CRON_SECRET', secret);
		expect((await post('?mode=apply', 'Bearer invalid')).status).toBe(401);
		expect((await post('?mode=apply&afterId=-1')).status).toBe(400);
		expect(mocks.backfill).not.toHaveBeenCalled();
		expect(mocks.revalidateTag).not.toHaveBeenCalled();
	});

	it('defaults to a dry run and leaves cached results alone', async () => {
		vi.stubEnv('CRON_SECRET', secret);
		mocks.backfill.mockResolvedValue({
			records: [{ id: 1, status: 'ready' }],
			nextAfterId: null,
		});
		const response = await post();
		expect(response.status).toBe(200);
		expect(response.headers.get('cache-control')).toBe('no-store');
		expect(mocks.backfill).toHaveBeenCalledWith({
			afterId: 0,
			mode: 'dry-run',
			regenerate: false,
		});
		expect(mocks.revalidateTag).not.toHaveBeenCalled();
		expect(mocks.revalidatePath).not.toHaveBeenCalled();
	});

	it.each([
		[{ id: 1, status: 'updated' }, 1],
		[{ id: 1, status: 'skipped', reason: 'existing' }, null],
		[{ id: 1, status: 'failed', reason: 'write-failed' }, 1],
	])('expires the project cache after an apply result %j', async (record, nextAfterId) => {
		vi.stubEnv('CRON_SECRET', secret);
		mocks.backfill.mockResolvedValue({ records: [record], nextAfterId });
		expect((await post('?mode=apply&afterId=0&regenerate=true')).status).toBe(200);
		expect(mocks.revalidateTag).toHaveBeenCalledWith(PUBLIC_PROJECTS_CACHE_TAG, { expire: 0 });
		expect(mocks.revalidatePath).toHaveBeenCalledWith('/');
	});
});
describe('OG recovery cron authorization', () => {
	it.each([undefined, '', 'Bearer wrong'])(
		'rejects missing or incorrect credentials before doing work',
		async (authorization) => {
			vi.stubEnv('CRON_SECRET', 'synthetic-cron-secret');
			const response = await GET(
				new Request('https://example.test/api/cron/og-images', {
					headers: authorization ? { authorization } : {},
				}),
			);
			expect(response.status).toBe(401);
			expect(response.headers.get('cache-control')).toBe('no-store');
			expect(mocks.reconcile).not.toHaveBeenCalled();
			expect(mocks.reconcileLogos).not.toHaveBeenCalled();
		},
	);
	it('fails closed when no secret is configured', async () => {
		vi.stubEnv('CRON_SECRET', undefined);
		expect(
			(
				await GET(
					new Request('https://example.test/api/cron/og-images', {
						headers: { authorization: 'Bearer ' },
					}),
				)
			).status,
		).toBe(401);
	});
	it('runs recovery with its own credential and no admin cookie', async () => {
		vi.stubEnv('CRON_SECRET', 'synthetic-cron-secret');
		mocks.reconcile.mockResolvedValue({ processed: 2, failed: 0 });
		mocks.reconcileLogos.mockResolvedValue({ processed: 1, failed: 0 });
		const response = await GET(
			new Request('https://example.test/api/cron/og-images', {
				headers: { authorization: 'Bearer synthetic-cron-secret' },
			}),
		);
		expect(await response.json()).toEqual({
			processed: 2,
			failed: 0,
			experienceLogos: { processed: 1, failed: 0 },
		});
		expect(response.headers.get('cache-control')).toBe('no-store');
	});
	it('returns a safe failure reference when recovery is unavailable', async () => {
		vi.stubEnv('CRON_SECRET', 'synthetic-cron-secret');
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mocks.reconcile.mockRejectedValue(new Error('database password secret'));
		const response = await GET(
			new Request('https://example.test/api/cron/og-images', {
				headers: { authorization: 'Bearer synthetic-cron-secret' },
			}),
		);
		expect(response.status).toBe(503);
		expect(JSON.stringify(await response.json())).not.toContain('password');
	});
});
