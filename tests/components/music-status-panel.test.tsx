import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/actions/music-status', () => ({ refreshMusicStatus: vi.fn() }));
const errorToast = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: errorToast } }));

import { MusicStatusPanel } from '@/components/admin/music-status-panel';
import { refreshMusicStatus } from '@/lib/actions/music-status';
import type { MusicDiagnostics } from '@/lib/music-status';

const diagnostics: MusicDiagnostics = {
	status: 'degraded',
	checkedAt: '2026-10-14T10:00:00.000Z',
	correlationId: 'attempt-id',
	integrations: [
		{ integration: 'listenbrainz-playing-now', status: 'empty', issues: [] },
		{ integration: 'listenbrainz-history', status: 'success', issues: [] },
		{
			integration: 'cover-art-archive',
			status: 'failed',
			issues: [
				{
					integration: 'cover-art-archive',
					operation: 'request',
					code: 'timeout',
				},
			],
		},
		{ integration: 'spotify-artwork', status: 'skipped', issues: [] },
	],
};

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('music status panel', () => {
	it('provides a named section, actionable text, and a deployment-log reference', () => {
		render(<MusicStatusPanel diagnostics={diagnostics} />);
		expect(screen.getByRole('region', { name: 'Estado de las integraciones' })).toBeTruthy();
		expect(
			screen.getByRole('heading', { level: 2, name: 'Estado de las integraciones' }),
		).toBeTruthy();
		expect(screen.getByText('Con incidencias')).toBeTruthy();
		expect(screen.getByText(/El servicio tardó demasiado/)).toBeTruthy();
		expect(screen.getByText('attempt-id')).toBeTruthy();
	});

	it('identifies empty history and skipped enrichment without reporting an incident', () => {
		render(
			<MusicStatusPanel
				diagnostics={{
					...diagnostics,
					status: 'empty',
					integrations: [
						{ integration: 'listenbrainz-playing-now', status: 'empty', issues: [] },
						{ integration: 'listenbrainz-history', status: 'empty', issues: [] },
						{ integration: 'cover-art-archive', status: 'skipped', issues: [] },
						{ integration: 'spotify-artwork', status: 'skipped', issues: [] },
					],
				}}
			/>,
		);
		expect(screen.getByText('Sin canciones recientes')).toBeTruthy();
		expect(screen.getByText('No hay canciones recientes.')).toBeTruthy();
		expect(screen.queryByText('Con incidencias')).toBeNull();
	});

	it('announces pending and successful refreshes while keeping the button labelled', async () => {
		let resolveRefresh!: (result: Awaited<ReturnType<typeof refreshMusicStatus>>) => void;
		vi.mocked(refreshMusicStatus).mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveRefresh = resolve;
				}),
		);
		render(<MusicStatusPanel diagnostics={diagnostics} />);
		const button = screen.getByRole('button', {
			name: 'Actualizar estado',
		}) as HTMLButtonElement;
		button.focus();
		fireEvent.submit(button.closest('form')!);
		await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
		expect(screen.getByRole('status').textContent).toBe('Actualizando estado…');
		fireEvent.submit(button.closest('form')!);
		expect(refreshMusicStatus).toHaveBeenCalledOnce();
		await act(async () => resolveRefresh({ data: { message: 'Estado actualizado.' } }));
		await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
		expect(screen.getByRole('status').textContent).toBe('Estado actualizado.');
		expect(document.activeElement).toBe(button);
	});

	it('shows action failures inline with an alert announcement', async () => {
		const message = 'No se pudo actualizar el estado. Vuelve a intentarlo.';
		vi.mocked(refreshMusicStatus).mockResolvedValue({
			serverError: message,
		});
		render(<MusicStatusPanel diagnostics={diagnostics} />);
		fireEvent.submit(
			screen.getByRole('button', { name: 'Actualizar estado' }).closest('form')!,
		);
		await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(message));
		expect(errorToast).not.toHaveBeenCalled();
	});
});
