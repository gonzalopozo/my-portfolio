import { timingSafeEqual } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { PUBLIC_PROJECTS_CACHE_TAG } from '@/lib/cache-tags';
import { backfillProjectImageBatch } from '@/lib/og-image/backfill';
import { reconcileExperienceLogos } from '@/lib/experience-logo';
import { reconcileProjectImages } from '@/lib/og-image/store';
import { reportOgImageError } from '@/lib/og-image-errors';
import { projectImageBackfillQuery } from '@/lib/schemas/project-image-backfill';

export const maxDuration = 60;
const headers = { 'Cache-Control': 'no-store' };

/** Cron has its own credential boundary and never depends on an admin cookie. */
function authorized(request: Request) {
	const secret = process.env.CRON_SECRET;
	const supplied = Buffer.from(request.headers.get('authorization') ?? '');
	const expected = Buffer.from(`Bearer ${secret ?? ''}`);
	return (
		Boolean(secret) &&
		supplied.length === expected.length &&
		timingSafeEqual(supplied, expected)
	);
}

export async function GET(request: Request) {
	if (!authorized(request)) {
		return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
	}
	try {
		const [projects, experienceLogos] = await Promise.allSettled([
			reconcileProjectImages(),
			reconcileExperienceLogos(),
		]);
		if (projects.status === 'rejected' || experienceLogos.status === 'rejected') {
			throw new Error('Image reconciliation failed.');
		}
		return Response.json(
			{ ...projects.value, experienceLogos: experienceLogos.value },
			{ headers },
		);
	} catch {
		const error = reportOgImageError('unexpected', 'cleanup');
		return Response.json(
			{ error: 'Reconciliation unavailable', reference: error.reference },
			{ status: 503, headers },
		);
	}
}

/** Backfill runs on operator demand and expires only the public project data. */
export async function POST(request: Request) {
	if (!authorized(request)) {
		return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
	}
	const inputs = projectImageBackfillQuery.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!inputs.success) {
		return Response.json({ error: 'Invalid backfill options' }, { status: 400, headers });
	}
	try {
		const result = await backfillProjectImageBatch(inputs.data);
		if (
			inputs.data.mode === 'apply' &&
			(result.nextAfterId === null ||
				result.records.some(
					(row) =>
						row.status === 'updated' ||
						(row.status === 'failed' && row.reason === 'write-failed'),
				))
		) {
			revalidateTag(PUBLIC_PROJECTS_CACHE_TAG, { expire: 0 });
			revalidatePath('/');
		}
		return Response.json(result, { headers });
	} catch {
		const error = reportOgImageError('unexpected', 'placeholder');
		return Response.json(
			{ error: 'Backfill unavailable', reference: error.reference },
			{ status: 503, headers },
		);
	}
}
