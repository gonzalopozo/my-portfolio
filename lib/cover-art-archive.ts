import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import type { MusicResult } from '@/lib/music-status';
import { parseMusicProviderUrl } from '@/lib/spotify-utils';

export async function getCoverArtArchiveResult(
	releaseId: string | null | undefined,
): Promise<MusicResult<string>> {
	if (!releaseId) return { status: 'skipped', data: null, issues: [] };

	const url = `https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-500`;
	const signal = AbortSignal.timeout(5_000);
	const integration = 'cover-art-archive';
	try {
		// The archive responds with 307 when a cover exists and 404 when it does not.
		const response = await fetch(url, {
			method: 'HEAD',
			redirect: 'manual',
			signal,
			cache: 'no-store',
		});
		if (response.status === 404) return { status: 'empty', data: null, issues: [] };
		if (response.ok) return { status: 'success', data: url, issues: [] };
		if (response.status === 307) {
			const location = parseMusicProviderUrl(response.headers.get('location'));
			if (
				location &&
				(location.hostname === 'archive.org' || location.hostname.endsWith('.archive.org'))
			) {
				return { status: 'success', data: url, issues: [] };
			}
			return {
				status: 'failed',
				data: null,
				issues: [{ integration, operation: 'validation', code: 'invalid-url' }],
			};
		}
		return {
			status: 'failed',
			data: null,
			issues: [
				{
					integration,
					operation: 'request',
					code: 'http-error',
					httpStatus: response.status,
				},
			],
		};
	} catch (error) {
		unstable_rethrow(error);
		return {
			status: 'failed',
			data: null,
			issues: [
				{
					integration,
					operation: 'request',
					code: signal.aborted ? 'timeout' : 'network-error',
				},
			],
		};
	}
}
