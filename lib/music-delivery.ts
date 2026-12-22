import 'server-only';

import { reportMusicIssues } from '@/lib/music-diagnostics';
import { publishMusicRevision } from '@/lib/music-redis';
import { recordMusicDelivery } from '@/lib/music-store';

export async function deliverMusicRevision(revision: number) {
	let status: Awaited<ReturnType<typeof publishMusicRevision>> | 'failed';
	try {
		status = await publishMusicRevision(revision);
	} catch {
		status = 'failed';
		reportMusicIssues([
			{ integration: 'realtime', operation: 'publish', code: 'delivery-failed' },
		]);
	}

	try {
		await recordMusicDelivery(revision, status);
	} catch {
		reportMusicIssues([
			{ integration: 'realtime', operation: 'persistence', code: 'database-error' },
		]);
	}
}
