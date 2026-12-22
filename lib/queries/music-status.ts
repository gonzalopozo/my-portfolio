import 'server-only';
import { requireAdminPage } from '@/lib/admin';
import { getMusicSnapshot } from '@/lib/queries/music';
import type { MusicDiagnostics } from '@/lib/music-status';

/** Authorize each read before accessing playback integration diagnostics. */
export async function getAdminMusicStatus(): Promise<MusicDiagnostics> {
	await requireAdminPage();
	const { status, checkedAt, correlationId, integrations, lastReceiptAt } =
		await getMusicSnapshot();
	return { status, checkedAt, correlationId, integrations, lastReceiptAt };
}
