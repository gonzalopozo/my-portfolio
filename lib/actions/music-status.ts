'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure } from '@/lib/actions/errors';
import type { AdminActionResult } from '@/lib/actions/result';
import { enrichCurrentMusic } from '@/lib/music-enrichment';
import { isPanoConfigured } from '@/lib/pano-playback';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { MUSIC_ISSUE_MESSAGES } from '@/lib/music-status';
import { getMusicSnapshot } from '@/lib/queries/music';

/** Retry artwork for the current track after authorization. */
export async function refreshMusicStatus(): Promise<AdminActionResult<{ message: string }>> {
	try {
		await requireAdmin();
	} catch (error) {
		return unexpectedActionFailure(error);
	}

	try {
		if (isPanoConfigured()) await enrichCurrentMusic(undefined, true);
		const snapshot = await getMusicSnapshot();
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
