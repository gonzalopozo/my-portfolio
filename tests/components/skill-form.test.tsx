import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFormAction } from '@/components/admin/admin-action-form';
import { SkillForm } from '@/components/admin/skill-form';
import { resolveSkillIconColors } from '@/lib/skill-icon-color';

const toasts = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

vi.mock('next/dynamic', () => ({
	default:
		() =>
		({ fullName }: { fullName?: string }) => (
			<input type="hidden" name="icon" id="icon" defaultValue={fullName ?? ''} />
		),
}));

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

it('reports server SVG validation inline while keeping the chosen file', async () => {
	const save = vi.fn(async () => ({
		validationErrors: { customIcon: { _errors: ['Selecciona un archivo SVG (.svg).'] } },
	}));
	render(<SkillForm action={save} />);
	const user = userEvent.setup();
	await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'React');
	await user.click(screen.getByRole('switch', { name: 'Usar icono personalizado' }));
	const input = screen.getByLabelText<HTMLInputElement>('Archivo del icono');
	const file = new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' });
	await user.upload(input, file);
	await user.click(screen.getByRole('button', { name: 'Crear habilidad' }));

	expect(await screen.findByRole('alert')).toHaveTextContent(
		'Archivo del icono. Selecciona un archivo SVG (.svg).',
	);
	expect(input.files?.[0]).toBe(file);
	expect(input).toHaveAttribute('aria-invalid', 'true');
	expect(input).toHaveAccessibleDescription(/Solo SVG.*Selecciona un archivo SVG/);
	expect(toasts.error).not.toHaveBeenCalled();
});

it.each([
	'La habilidad ha cambiado. Recarga la página e inténtalo de nuevo.',
	'La habilidad ya no existe.',
])('shows the skill edit rejection message as a toast: %s', async (message) => {
	const save = vi.fn(async () => ({ serverError: message }));
	render(
		<SkillForm
			action={save}
			initialValues={{
				name: 'React',
				type: 'frontend',
				icon: null,
				url: null,
				useColor: false,
				customColor: null,
			}}
		/>,
	);
	await userEvent.setup().click(screen.getByRole('button', { name: 'Guardar cambios' }));

	await waitFor(() => {
		expect(toasts.error).toHaveBeenCalledExactlyOnceWith(message, {
			id: expect.any(String),
			closeButton: true,
			duration: Infinity,
		});
	});
	expect(screen.queryByRole('alert')).toBeNull();
});

describe('SkillForm custom icon control', () => {
	it('reveals an SVG-only uploader and preserves the library selection across toggles', () => {
		const { container } = render(
			<SkillForm
				action={action}
				initialValues={{
					name: 'React',
					type: 'frontend',
					icon: 'SiReact|si',
					url: null,
					useColor: false,
					customColor: null,
				}}
			/>,
		);
		const input = container.querySelector<HTMLInputElement>('[name="customIcon"]')!;
		expect(input.disabled).toBe(true);
		const toggle = screen.getByRole('switch', { name: 'Usar icono personalizado' });
		fireEvent.click(toggle);
		expect(input.disabled).toBe(false);
		expect(input.required).toBe(true);
		expect(input.accept).toBe('.svg,image/svg+xml');
		expect(input.closest('[hidden]')).toBeNull();
		expect(new FormData(container.querySelector('form')!).get('useCustomIcon')).toBe('on');
		fireEvent.click(toggle);
		expect(input.disabled).toBe(true);
		const data = new FormData(container.querySelector('form')!);
		expect(data.get('icon')).toBe('SiReact|si');
		expect(data.get('useCustomIcon')).toBeNull();
		expect(data.get('customIcon')).toBeNull();
	});

	it('opens in custom mode with the saved preview and optional replacement', () => {
		const { container } = render(
			<SkillForm
				action={action}
				initialValues={{
					name: 'Custom',
					type: 'tools',
					icon: null,
					customIconUrl:
						'https://icons.public.blob.vercel-storage.com/skill-icons/icon.svg',
					url: null,
					useColor: true,
					customColor: '#123456',
				}}
				customIconPreview={<svg aria-label="Saved icon" />}
			/>,
		);
		expect(
			screen
				.getByRole('switch', { name: 'Usar icono personalizado' })
				.getAttribute('aria-checked'),
		).toBe('true');
		expect(screen.getByLabelText('Saved icon')).toBeTruthy();
		expect(container.querySelector<HTMLInputElement>('[name="customIcon"]')?.required).toBe(
			false,
		);
		expect(container.querySelector<HTMLInputElement>('[name="customColor"]')?.value).toBe(
			'#123456',
		);
	});

	it('reports invalid files and allows a corrected file or library mode', () => {
		render(<SkillForm action={action} />);
		const toggle = screen.getByRole('switch', { name: 'Usar icono personalizado' });
		fireEvent.click(toggle);
		const input = screen.getByLabelText('Archivo del icono') as HTMLInputElement;
		const submit = screen.getByRole('button', { name: 'Crear habilidad' }) as HTMLButtonElement;
		fireEvent.change(input, {
			target: { files: [new File(['image'], 'icon.png', { type: 'image/png' })] },
		});
		expect(screen.getByRole('alert').textContent).toContain('SVG');
		expect(input.getAttribute('aria-invalid')).toBe('true');
		expect(submit.disabled).toBe(true);
		fireEvent.click(toggle);
		expect(submit.disabled).toBe(false);
		fireEvent.click(toggle);
		fireEvent.change(input, {
			target: {
				files: [
					new File([' '.repeat(256 * 1024 + 1)], 'icon.svg', { type: 'image/svg+xml' }),
				],
			},
		});
		expect(screen.getByRole('alert').textContent).toContain('256 KiB');
		fireEvent.change(input, {
			target: { files: [new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' })] },
		});
		expect(screen.queryByRole('alert')).toBeNull();
		expect(input.validity.customError).toBe(false);
		expect(submit.disabled).toBe(false);
	});
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const action = async () => ({});

describe('SkillForm color control', () => {
	it('updates both theme previews from the hex input and picker and submits the selected color', async () => {
		const save = vi.fn<AdminFormAction>().mockResolvedValue({});
		render(
			<SkillForm
				action={save}
				initialValues={{
					name: 'React',
					type: 'frontend',
					icon: 'SiReact|si',
					url: null,
					useColor: true,
					customColor: '#61dafb',
				}}
			/>,
		);
		const light = screen.getByRole('img', {
			name: 'Vista previa del color en tema claro #000000',
		});
		const dark = screen.getByRole('img', {
			name: 'Vista previa del color en tema oscuro #61dafb',
		});
		expect(light.style.backgroundColor).toBe('rgb(0, 0, 0)');
		expect(dark.style.backgroundColor).toBe('rgb(97, 218, 251)');
		const user = userEvent.setup();
		await user.click(screen.getByRole('button', { name: /Seleccionar color del icono/ }));
		const hex = screen.getByRole<HTMLInputElement>('textbox', { name: 'Hex' });
		fireEvent.change(hex, { target: { value: '#ff0000' } });
		expect(light.style.backgroundColor).toBe('rgb(255, 0, 0)');
		expect(dark.style.backgroundColor).toBe('rgb(255, 0, 0)');
		expect(light).toHaveAccessibleName('Vista previa del color en tema claro #ff0000');
		expect(dark).toHaveAccessibleName('Vista previa del color en tema oscuro #ff0000');

		fireEvent.keyDown(screen.getByRole('slider', { name: 'Matiz' }), { key: 'ArrowRight' });
		expect(hex.value).not.toBe('#ff0000');
		const colors = resolveSkillIconColors(hex.value);
		expect(light).toHaveAccessibleName(`Vista previa del color en tema claro ${colors.light}`);
		expect(dark).toHaveAccessibleName(`Vista previa del color en tema oscuro ${colors.dark}`);

		fireEvent.change(hex, { target: { value: '#fffdd0' } });
		expect(light.style.backgroundColor).toBe('rgb(0, 0, 0)');
		expect(dark.style.backgroundColor).toBe('rgb(255, 253, 208)');
		await user.keyboard('{Escape}');
		await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
		await waitFor(() => expect(save).toHaveBeenCalledOnce());
		expect(save.mock.calls[0]?.[0].get('customColor')).toBe('#fffdd0');
	});

	it('reveals the picker with its default HEX when switched on', () => {
		const { container } = render(<SkillForm action={action} />);
		expect(container.querySelector('[name="customColor"]')).toBeNull();

		fireEvent.click(screen.getByRole('switch', { name: 'Usar color personalizado' }));
		expect(container.querySelector<HTMLInputElement>('[name="customColor"]')?.value).toBe(
			'#66696d',
		);
		const enabledData = new FormData(container.querySelector('form')!);
		expect(enabledData.get('useColor')).toBe('on');
		expect(enabledData.get('customColor')).toBe('#66696d');
		expect(screen.getAllByRole('img', { name: /Vista previa del color en tema/ })).toHaveLength(
			2,
		);

		fireEvent.click(screen.getByRole('switch', { name: 'Usar color personalizado' }));
		expect(container.querySelector('[name="customColor"]')).toBeNull();
		expect(screen.queryByRole('img', { name: /Vista previa del color en tema/ })).toBeNull();
		expect(new FormData(container.querySelector('form')!).get('useColor')).toBeNull();
	});

	it('initializes editing from the saved color', () => {
		const { container } = render(
			<SkillForm
				action={action}
				initialValues={{
					name: 'React',
					type: 'frontend',
					icon: 'SiReact|si',
					url: null,
					useColor: true,
					customColor: '#A1B2C3',
				}}
			/>,
		);

		expect(container.querySelector<HTMLInputElement>('[name="customColor"]')?.value).toBe(
			'#a1b2c3',
		);
		expect(
			screen
				.getByRole('switch', { name: 'Usar color personalizado' })
				.getAttribute('aria-checked'),
		).toBe('true');
	});
});
