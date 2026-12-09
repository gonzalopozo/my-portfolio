import 'server-only';
import { and, asc, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { projects } from '@/db/schema/portfolio';
import { getPublicBlob } from '@/lib/blob';
import { getBlobPublicHostname } from '@/lib/blob-environment';
import {
	backfillImageFailure,
	type ProjectImageBackfillQuery,
	type ProjectImageBackfillResult,
} from '@/lib/schemas/project-image-backfill';
import { isProjectImageUrl } from '@/lib/security/blob-ownership';
import { ImageBudget, MAX_OG_SOURCE_BYTES, OgImageOperationError } from './budget';
import { generateBlurDataUrl, hasUsableBlurDataUrl, validateOgImage } from './raster';

const BATCH_SIZE = 5;
const CONCURRENCY = 2;
type ProjectImage = Pick<typeof projects.$inferSelect, 'id' | 'ogImageUrl' | 'ogImageBlurDataUrl'>;
type BackfillRecord = ProjectImageBackfillResult['records'][number];

async function readOriginal(url: URL, budget: ImageBudget): Promise<Buffer | null> {
	return await budget.run(5000, async (signal) => {
		const blob = await getPublicBlob(url, signal);
		if (!blob) return null;
		const reader = blob.stream.getReader();
		const cancel = () => {
			void reader.cancel().catch(() => undefined);
		};
		signal.addEventListener('abort', cancel, { once: true });
		let total = 0;
		const chunks: Uint8Array[] = [];
		try {
			if (blob.size > MAX_OG_SOURCE_BYTES) throw new OgImageOperationError('too-large');
			while (true) {
				signal.throwIfAborted();
				const { value, done } = await reader.read();
				if (done) return Buffer.concat(chunks, total);
				total += value.byteLength;
				if (total > MAX_OG_SOURCE_BYTES) throw new OgImageOperationError('too-large');
				chunks.push(value);
			}
		} finally {
			signal.removeEventListener('abort', cancel);
			await reader.cancel().catch(() => undefined);
		}
	});
}

async function backfillProjectImage(
	row: ProjectImage,
	options: ProjectImageBackfillQuery,
	budget: ImageBudget,
): Promise<BackfillRecord> {
	const { id, ogImageUrl, ogImageBlurDataUrl } = row;
	if (!ogImageUrl || !isProjectImageUrl(ogImageUrl, id, getBlobPublicHostname()))
		return { id, status: 'failed', reason: 'unowned' };
	if (!options.regenerate && (await hasUsableBlurDataUrl(ogImageBlurDataUrl, budget)))
		return { id, status: 'skipped', reason: 'existing' };

	let preview: string;
	try {
		const original = await readOriginal(new URL(ogImageUrl), budget);
		if (!original) return { id, status: 'failed', reason: 'missing' };
		await validateOgImage(original, budget);
		preview = await generateBlurDataUrl(original, budget);
	} catch (error) {
		const reason = backfillImageFailure.safeParse(
			error instanceof OgImageOperationError ? error.code : 'storage-failed',
		);
		return { id, status: 'failed', reason: reason.success ? reason.data : 'storage-failed' };
	}
	if (options.mode === 'dry-run') return { id, status: 'ready' };

	try {
		const updated = await budget.run(3000, () =>
			db
				.update(projects)
				.set({ ogImageBlurDataUrl: preview, updatedAt: projects.updatedAt })
				.where(
					and(
						eq(projects.id, id),
						eq(projects.ogImageUrl, ogImageUrl),
						ogImageBlurDataUrl === null
							? isNull(projects.ogImageBlurDataUrl)
							: eq(projects.ogImageBlurDataUrl, ogImageBlurDataUrl),
					),
				)
				.returning({ id: projects.id }),
		);
		return updated.length
			? { id, status: 'updated' }
			: { id, status: 'skipped', reason: 'changed' };
	} catch {
		// A lost write response may still require cache invalidation.
		return { id, status: 'failed', reason: 'write-failed' };
	}
}

/** Keep per-invocation memory and provider calls bounded on resumable runs. */
export async function backfillProjectImageBatch(
	options: ProjectImageBackfillQuery,
): Promise<ProjectImageBackfillResult> {
	const budget = new ImageBudget(45_000);
	const rows = await budget.run(3000, () =>
		db
			.select({
				id: projects.id,
				ogImageUrl: projects.ogImageUrl,
				ogImageBlurDataUrl: projects.ogImageBlurDataUrl,
			})
			.from(projects)
			.where(and(gt(projects.id, options.afterId), isNotNull(projects.ogImageUrl)))
			.orderBy(asc(projects.id))
			.limit(BATCH_SIZE + 1),
	);
	const batch = rows.slice(0, BATCH_SIZE);
	const records: BackfillRecord[] = [];
	for (let index = 0; index < batch.length; index += CONCURRENCY) {
		const group = await Promise.all(
			batch
				.slice(index, index + CONCURRENCY)
				.map((row) => backfillProjectImage(row, options, budget)),
		);
		records.push(...group);
	}
	return {
		nextAfterId: rows.length > BATCH_SIZE ? rows[BATCH_SIZE - 1].id : null,
		records,
	};
}
