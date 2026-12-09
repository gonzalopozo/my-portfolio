import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFormAction } from '@/components/admin/admin-action-form';
import { SettingsForm } from '@/components/admin/settings-form';

const toasts = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const fields = (
	<>
		<label htmlFor="statusMessage">Mensaje de estado</label>
		<textarea id="statusMessage" name="statusMessage" defaultValue="Original status" />
		<label htmlFor="resumeUrl">URL del currículum</label>
		<input
			id="resumeUrl"
			name="resumeUrl"
			type="url"
			defaultValue="https://example.test/resume.pdf"
			aria-describedby="resume-help"
		/>
		<p id="resume-help">Enlace al documento.</p>
	</>
);
const buttons = <button type="submit">Guardar configuración</button>;

beforeEach(() => {
	vi.clearAllMocks();
});

describe('settings form hydration and saving', () => {
	it('keeps fields unavailable until hydration can preserve edits', async () => {
		const action = vi.fn<AdminFormAction>();
		const content = (
			<SettingsForm action={action} buttons={buttons}>
				{fields}
			</SettingsForm>
		);
		const container = document.createElement('div');
		container.innerHTML = renderToString(content);
		document.body.append(container);
		const query = within(container);
		const status = query.getByRole('textbox', { name: 'Mensaje de estado' });
		let root: Root | undefined;
		try {
			expect(status).toBeDisabled();
			expect(query.getByRole('textbox', { name: 'URL del currículum' })).toBeDisabled();
			expect(query.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
			await act(async () => {
				root = hydrateRoot(container, content);
			});
			expect(status).toBeEnabled();
			const user = userEvent.setup();
			await user.clear(status);
			await user.type(status, 'Restored status');
			expect(status).toHaveValue('Restored status');
			expect(action).not.toHaveBeenCalled();
		} finally {
			act(() => root?.unmount());
			container.remove();
		}
	});

	it('submits edits once and waits for completion before enabling fields', async () => {
		const request = Promise.withResolvers<Awaited<ReturnType<AdminFormAction>>>();
		const action = vi.fn<AdminFormAction>().mockReturnValue(request.promise);
		render(
			<SettingsForm action={action} buttons={buttons}>
				{fields}
			</SettingsForm>,
		);
		const form = screen.getByRole('form', { name: 'Configuración del portfolio' });
		const status = screen.getByRole('textbox', { name: 'Mensaje de estado' });
		const button = screen.getByRole('button', { name: 'Guardar configuración' });
		const user = userEvent.setup();
		await user.clear(status);
		await user.type(status, 'Restored status');
		await user.click(button);
		try {
			expect(action).toHaveBeenCalledOnce();
			expect(action.mock.calls[0][0].get('statusMessage')).toBe('Restored status');
			expect(action.mock.calls[0][0].get('resumeUrl')).toBe(
				'https://example.test/resume.pdf',
			);
			expect(form).toHaveAttribute('aria-busy', 'true');
			expect(status).toBeDisabled();
			expect(button).toBeDisabled();
			expect(screen.queryByRole('status')).toBeNull();
			await user.click(button);
			expect(action).toHaveBeenCalledOnce();
		} finally {
			await act(async () => request.resolve({}));
		}
		expect(form).toHaveAttribute('aria-busy', 'false');
		expect(button).toBeEnabled();
		expect(screen.getByRole('status')).toHaveTextContent('Configuración guardada.');
	});

	it('keeps edits and connects server validation to the field and its existing help text', async () => {
		const action = vi
			.fn<AdminFormAction>()
			.mockResolvedValueOnce({
				validationErrors: { resumeUrl: { _errors: ['Usa un enlace válido.'] } },
			})
			.mockResolvedValueOnce({});
		render(
			<SettingsForm action={action} buttons={buttons}>
				{fields}
			</SettingsForm>,
		);
		const user = userEvent.setup();
		const resume = screen.getByRole('textbox', { name: 'URL del currículum' });
		const submit = screen.getByRole('button', { name: 'Guardar configuración' });
		await user.clear(resume);
		await user.type(resume, 'https://example.test/edited.pdf');
		await user.click(submit);

		expect(await screen.findByRole('alert')).toHaveTextContent(
			'URL del currículum. Usa un enlace válido.',
		);
		expect(resume).toHaveValue('https://example.test/edited.pdf');
		expect(resume).toHaveAttribute('aria-invalid', 'true');
		expect(resume).toHaveAccessibleDescription(
			'Enlace al documento. URL del currículum. Usa un enlace válido.',
		);
		expect(toasts.error).not.toHaveBeenCalled();

		await user.click(submit);
		expect(await screen.findByRole('status')).toHaveTextContent('Configuración guardada.');
		expect(screen.queryByRole('alert')).toBeNull();
		expect(resume).not.toHaveAttribute('aria-invalid');
		expect(resume).toHaveAttribute('aria-describedby', 'resume-help');
	});

	it('shows only the returned message when a valid form cannot be saved', async () => {
		const message = 'No se pudo completar la operación. Inténtalo de nuevo.';
		const action = vi.fn<AdminFormAction>().mockResolvedValue({ serverError: message });
		render(
			<SettingsForm action={action} buttons={buttons}>
				{fields}
			</SettingsForm>,
		);

		await userEvent
			.setup()
			.click(screen.getByRole('button', { name: 'Guardar configuración' }));

		await waitFor(() => {
			expect(toasts.error).toHaveBeenCalledExactlyOnceWith(message, {
				id: expect.any(String),
				closeButton: true,
				duration: Infinity,
			});
		});
		expect(screen.queryByRole('alert')).toBeNull();
		expect(screen.queryByRole('status')).toBeNull();
	});
});
