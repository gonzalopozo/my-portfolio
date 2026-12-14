import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin', () => ({ requireAdmin: vi.fn() }));
vi.mock('@/lib/music-enrichment', () => ({ enrichCurrentMusic: vi.fn() }));
vi.mock('@/lib/pano-playback', () => ({ isPanoConfigured: () => true }));
vi.mock('@/lib/queries/music', () => ({ getMusicSnapshot: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { refreshMusicStatus } from '@/lib/actions/music-status';
import { requireAdmin } from '@/lib/admin';
import { enrichCurrentMusic } from '@/lib/music-enrichment';
import { getMusicSnapshot } from '@/lib/queries/music';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { MusicSnapshot } from '@/lib/music-status';

const snapshot: MusicSnapshot = {
	status: 'empty',
	track: null,
	checkedAt: '2026-10-14T10:00:00.000Z',
	correlationId: 'attempt-id',
	lastReceiptAt: null,
	integrations: [],
};

beforeEach(() => {
	vi.mocked(getMusicSnapshot).mockResolvedValue(snapshot);
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.resetAllMocks();
	vi.restoreAllMocks();
});

describe('refresh music status', () => {
	it('propagates authorization rejection before enrichment or reads', async () => {
		vi.mocked(requireAdmin).mockImplementation(async () => redirect('/login'));
		await expect(refreshMusicStatus()).rejects.toMatchObject({
			digest: expect.stringContaining('/login'),
		});
		expect(enrichCurrentMusic).not.toHaveBeenCalled();
		expect(getMusicSnapshot).not.toHaveBeenCalled();
		expect(revalidatePath).not.toHaveBeenCalled();
	});

	it('retries the artwork before reloading the status page', async () => {
		await expect(refreshMusicStatus()).resolves.toEqual({
			data: { message: 'Estado actualizado.' },
		});
		expect(enrichCurrentMusic).toHaveBeenCalledWith(undefined, true);
		expect(getMusicSnapshot).toHaveBeenCalledOnce();
		expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/dashboard/music-status');
		expect(vi.mocked(requireAdmin).mock.invocationCallOrder[0]).toBeLessThan(
			vi.mocked(enrichCurrentMusic).mock.invocationCallOrder[0],
		);
	});

	it('reports remaining integration incidents', async () => {
		vi.mocked(getMusicSnapshot).mockResolvedValue({ ...snapshot, status: 'unavailable' });
		expect((await refreshMusicStatus()).data?.message).toContain('Hay incidencias');
	});

	it('returns safe feedback if an enrichment retry fails', async () => {
		vi.mocked(enrichCurrentMusic).mockRejectedValue(new Error('secret integration detail'));
		expect((await refreshMusicStatus()).serverError).toBe(
			'No se pudo actualizar el estado. Vuelve a intentarlo.',
		);
		expect(getMusicSnapshot).not.toHaveBeenCalled();
		expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret');
	});
});
