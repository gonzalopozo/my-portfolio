import 'server-only';
import { randomUUID } from 'node:crypto';
import { logOperation } from '@/lib/observability/logger';
import type { MusicIssue } from '@/lib/music-status';

/** Emit only allowlisted metadata from expected provider failures. */
export function reportMusicIssues(issues: MusicIssue[], correlationId = randomUUID()): void {
	for (const issue of issues) {
		const level =
			issue.integration === 'refresh' ||
			(issue.integration.startsWith('listenbrainz-') &&
				process.env.NODE_ENV !== 'development')
				? 'error'
				: 'warn';
		logOperation(level, {
			operation: `music.${issue.integration}.${issue.operation}`,
			classification: issue.code,
			reference: correlationId,
			status: issue.httpStatus,
		});
	}
}
