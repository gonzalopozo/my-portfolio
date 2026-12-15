import { unstable_rethrow } from 'next/navigation';
import { after } from 'next/server';
import { deliverMusicRevision } from '@/lib/music-delivery';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { enrichCurrentMusic } from '@/lib/music-enrichment';
import { savePlayback } from '@/lib/music-store';
import { getPlaybackObservation } from '@/lib/pano-observation';
import { hasPanoToken } from '@/lib/pano-playback';
import { panoSubmissionSchema } from '@/lib/schemas/music';

export const maxDuration = 60;

const MAX_BODY_BYTES = 512 * 1024;

class BodyLimitError extends Error {}

async function readJson(request: Request): Promise<unknown> {
	const reader = request.body?.getReader();
	if (!reader) throw new Error('Empty request.');
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let bytes = 0;
	let content = '';

	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) return JSON.parse(content + decoder.decode()) as unknown;
			bytes += value.byteLength;
			if (bytes > MAX_BODY_BYTES) throw new BodyLimitError();
			content += decoder.decode(value, { stream: true });
		}
	} finally {
		void reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}

function rejectListen(status: number, error: string) {
	return Response.json(
		{ status: 'error', code: status, error, recording_msid: null },
		{ status },
	);
}

export async function POST(request: Request) {
	const receivedAt = Date.now();
	if (!hasPanoToken(request.headers.get('authorization')))
		return rejectListen(401, 'Invalid token.');
	if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
		return rejectListen(415, 'Expected application/json.');
	}
	if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
		return rejectListen(413, 'Submission is too large.');
	}

	let input: unknown;
	try {
		input = await readJson(request);
	} catch (error) {
		return error instanceof BodyLimitError
			? rejectListen(413, 'Submission is too large.')
			: rejectListen(400, 'Invalid JSON.');
	}

	const parsed = panoSubmissionSchema.safeParse(input);
	if (!parsed.success) return rejectListen(400, 'Invalid listen submission.');
	const observation = getPlaybackObservation(parsed.data, receivedAt);
	if (!observation) return rejectListen(400, 'Invalid listen timestamp.');

	try {
		const revision = await savePlayback(observation);
		if (revision !== null) {
			await deliverMusicRevision(revision);
			after(async () => {
				try {
					await enrichCurrentMusic(observation.trackKey);
				} catch (error) {
					unstable_rethrow(error);
					reportMusicIssues([
						{
							integration: 'spotify-search',
							operation: 'persistence',
							code: 'database-error',
						},
					]);
				}
			});
		}
		return Response.json({ status: 'ok', code: null, error: null, recording_msid: null });
	} catch (error) {
		unstable_rethrow(error);
		reportMusicIssues([
			{ integration: 'pano', operation: 'persistence', code: 'database-error' },
		]);
		return rejectListen(503, 'Playback could not be saved.');
	}
}
