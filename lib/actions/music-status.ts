'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure } from '@/lib/actions/errors';
import type { AdminActionResult } from '@/lib/actions/result';
import { MUSIC_CACHE_TAG } from '@/lib/cache-tags';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { MUSIC_ISSUE_MESSAGES } from '@/lib/music-status';
import { getMusicSnapshot } from '@/lib/queries/last-fm';

/** Expire and reload the shared music cache after authorization. */
export async function refreshMusicStatus(): Promise<AdminActionResult<{ message: string }>> {
	try {
		await requireAdmin();
	} catch (error) {
		return unexpectedActionFailure(error);
	}

	// This action accepts no input; no client data controls the cache tag or request.
	try {
		updateTag(MUSIC_CACHE_TAG);
		const snapshot = await getMusicSnapshot();
		revalidatePath('/');
		revalidatePath('/dashboard/music-status');
		return {
			data: {
				message:
					snapshot.status === 'unavailable' || snapshot.status === 'degraded'
						? 'Estado actualizado. Hay incidencias en la integración; consulta los detalles.'
						: 'Estado actualizado.',
			},
		};
	} catch (error) {
		unstable_rethrow(error);
		reportMusicIssues([
			{ integration: 'refresh', operation: 'refresh', code: 'refresh-failed' },
		]);
		return { serverError: MUSIC_ISSUE_MESSAGES['refresh-failed'] };
	}
}
