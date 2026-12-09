import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import type { openDatabase } from '../../db/client';
import { projects } from '../../db/schema/portfolio';
import { temporaryDatabase } from '../fixtures/database';

const mocks = vi.hoisted(() => ({
	db: undefined as unknown as ReturnType<typeof openDatabase>['db'],
	read: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({
	get db() {
		return mocks.db;
	},
}));
vi.mock('@/lib/blob', () => ({ getPublicBlob: mocks.read }));

import { backfillProjectImageBatch } from '@/lib/og-image/backfill';
import { decodeBlurDataUrl } from '@/lib/og-image/blur-data-url';
import { MAX_OG_SOURCE_BYTES } from '@/lib/og-image/budget';

const origin = 'https://store.public.blob.vercel-storage.com';
const originalUrl = `${origin}/og-images/1-123.png`;
const apply = { afterId: 0, mode: 'apply', regenerate: false } as const;
let fixture: Awaited<ReturnType<typeof temporaryDatabase>>;
let source: Buffer;

function imageStream(bytes: Buffer) {
	return {
		size: bytes.length,
		stream: new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new Uint8Array(bytes));
				controller.close();
			},
		}),
	};
}

beforeEach(async () => {
	fixture = await temporaryDatabase();
	mocks.db = fixture.db;
	source = await sharp({ create: { width: 80, height: 40, channels: 3, background: 'red' } })
		.png()
		.toBuffer();
	mocks.read.mockReset().mockImplementation(async () => imageStream(source));
	vi.stubEnv('BLOB_PUBLIC_HOSTNAME', origin);
	vi.stubEnv('VERCEL_ENV', undefined);
	vi.stubEnv('APP_ENV', 'test');
	await fixture.db.update(projects).set({ ogImageUrl: originalUrl });
});

afterEach(async () => {
	vi.unstubAllEnvs();
	await fixture.close();
});

const getProject = () => fixture.db.query.projects.findFirst({ where: eq(projects.id, 1) });

describe('project preview backfill', () => {
	it('reports dry runs, preserves image metadata, and skips completed work on replay', async () => {
		const before = await getProject();
		expect(await backfillProjectImageBatch({ ...apply, mode: 'dry-run' })).toEqual({
			nextAfterId: null,
			records: [{ id: 1, status: 'ready' }],
		});
		expect(await getProject()).toEqual(before);
		expect((await backfillProjectImageBatch(apply)).records).toEqual([
			{ id: 1, status: 'updated' },
		]);
		const after = await getProject();
		expect(after).toMatchObject({ ogImageUrl: originalUrl, updatedAt: before?.updatedAt });
		expect(decodeBlurDataUrl(after?.ogImageBlurDataUrl ?? null)).not.toBeNull();
		mocks.read.mockClear();
		expect((await backfillProjectImageBatch(apply)).records).toEqual([
			{ id: 1, status: 'skipped', reason: 'existing' },
		]);
		expect(mocks.read).not.toHaveBeenCalled();
		expect((await backfillProjectImageBatch({ ...apply, regenerate: true })).records).toEqual([
			{ id: 1, status: 'updated' },
		]);
		expect(mocks.read).toHaveBeenCalledOnce();
	});

	it('reports inaccessible, corrupt and oversized originals without writing previews', async () => {
		mocks.read
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(imageStream(Buffer.from('not an image')))
			.mockResolvedValueOnce({ ...imageStream(source), size: MAX_OG_SOURCE_BYTES + 1 })
			.mockRejectedValueOnce(new Error('private storage diagnostics'));
		for (const reason of ['missing', 'invalid-image', 'too-large', 'storage-failed']) {
			const result = await backfillProjectImageBatch(apply);
			expect(result.records).toEqual([{ id: 1, status: 'failed', reason }]);
		}
		expect((await getProject())?.ogImageBlurDataUrl).toBeNull();
	});

	it('never fetches a reference outside the configured project storage path', async () => {
		await fixture.db.update(projects).set({ ogImageUrl: 'https://elsewhere.test/photo.jpg' });
		expect((await backfillProjectImageBatch(apply)).records).toEqual([
			{ id: 1, status: 'failed', reason: 'unowned' },
		]);
		expect(mocks.read).not.toHaveBeenCalled();
	});

	it('paginates by primary key and skips rows without an image', async () => {
		await fixture.db.insert(projects).values(
			[2, 3, 4, 5, 6, 7].map((id) => ({
				id,
				title: `Project ${id}`,
				description: 'Fixture',
				ogImageUrl: id === 4 ? null : `${origin}/og-images/${id}-123.png`,
			})),
		);
		const page = await backfillProjectImageBatch(apply);
		expect(page.records.map(({ id }) => id)).toEqual([1, 2, 3, 5, 6]);
		expect(page.nextAfterId).toBe(6);
		const next = await backfillProjectImageBatch({ ...apply, afterId: 6 });
		expect(next).toEqual({ nextAfterId: null, records: [{ id: 7, status: 'updated' }] });
	});

	it('skips a stale preview write if the project image changes mid-batch', async () => {
		await fixture.db.update(projects).set({ ogImageBlurDataUrl: 'malformed preview' });
		const started = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		mocks.read.mockImplementationOnce(async () => {
			started.resolve();
			await release.promise;
			return imageStream(source);
		});
		const pending = backfillProjectImageBatch(apply);
		await started.promise;
		try {
			await fixture.db.update(projects).set({ ogImageUrl: `${origin}/og-images/1-124.png` });
			await fixture.db.update(projects).set({ ogImageBlurDataUrl: 'replacement preview' });
		} finally {
			release.resolve();
		}
		expect((await pending).records).toEqual([{ id: 1, status: 'skipped', reason: 'changed' }]);
		expect((await getProject())?.ogImageBlurDataUrl).toBe('replacement preview');
	});
});
