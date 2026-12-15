import { unstable_rethrow } from 'next/navigation';
import { connection } from 'next/server';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { getMusicState } from '@/lib/queries/music';

export async function GET() {
	await connection();
	const headers = { 'Cache-Control': 'no-store' };
	try {
		return Response.json(await getMusicState(), { headers });
	} catch (error) {
		unstable_rethrow(error);
		reportMusicIssues([
			{ integration: 'pano', operation: 'persistence', code: 'database-error' },
		]);
		return Response.json(
			{ error: 'Music is temporarily unavailable.' },
			{ status: 503, headers },
		);
	}
}
