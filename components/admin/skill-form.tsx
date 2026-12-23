'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Plus, Save } from 'lucide-react';
import { ColorPickerField } from '@/components/admin/color-picker';
import { IconPickerSkeleton } from '@/components/admin/icon-picker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { AdminActionForm, type AdminFormAction } from '@/components/admin/admin-action-form';
import { DEFAULT_SKILL_COLOR } from '@/lib/schemas/skills';
import { getSkillIconFileError, SKILL_ICON_ACCEPT } from '@/lib/schemas/skill-icon';
import { resolveSkillIconColors } from '@/lib/skill-icon-color';
import type { SkillType } from '@/lib/types';

const IconPicker = dynamic(
	() => import('@/components/admin/icon-picker').then((mod) => mod.IconPicker),
	{ loading: () => <IconPickerSkeleton /> },
);

const SKILL_FIELDS = {
	name: 'Nombre',
	type: 'Categoría',
	useCustomIcon: 'Icono personalizado',
	icon: 'Icono',
	customIcon: 'Archivo del icono',
	url: 'URL',
	useColor: 'Usar color personalizado',
	customColor: 'Color del icono',
};

interface SkillFormProps {
	action: AdminFormAction;
	customIconPreview?: ReactNode;
	initialValues?: {
		name: string;
		type: SkillType;
		icon: string | null;
		customIconUrl?: string | null;
		url: string | null;
		useColor: boolean;
		customColor: string | null;
	};
}

interface CustomIconUploadProps {
	disabled: boolean;
	savedIconUrl?: string | null;
	preview?: ReactNode;
	onError: (error: string | null) => void;
}

function CustomIconUpload({ disabled, savedIconUrl, preview, onError }: CustomIconUploadProps) {
	const [fileError, setFileError] = useState<string | null>(null);
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor="customIcon">Archivo del icono</Label>
			{savedIconUrl ? (
				<div className="flex items-center gap-3 rounded-md border border-input bg-muted/30 p-3">
					{preview}
					<p className="text-sm text-muted-foreground">
						Icono guardado. Selecciona otro archivo para reemplazarlo.
					</p>
				</div>
			) : null}
			<Input
				type="file"
				id="customIcon"
				name="customIcon"
				accept={SKILL_ICON_ACCEPT}
				required={!savedIconUrl}
				disabled={disabled}
				aria-invalid={Boolean(fileError)}
				aria-describedby={fileError ? 'customIconHelp customIconError' : 'customIconHelp'}
				onChange={(event) => {
					const file = event.currentTarget.files?.[0];
					const error = file ? getSkillIconFileError(file) : null;
					event.currentTarget.setCustomValidity(error ?? '');
					setFileError(error);
					onError(error);
				}}
			/>
			<p id="customIconHelp" className="text-xs text-muted-foreground">
				Solo SVG, hasta 256 KiB. Se convertirá a un solo color para adaptarse al tema y al
				color personalizado. Usa trazados sin imágenes, referencias ni efectos.
			</p>
			{fileError ? (
				<p id="customIconError" role="alert" className="text-sm text-destructive">
					{fileError}
				</p>
			) : null}
		</div>
	);
}

export function SkillForm({ action, initialValues, customIconPreview }: SkillFormProps) {
	const [useColor, setUseColor] = useState(initialValues?.useColor ?? false);
	const [useCustomIcon, setUseCustomIcon] = useState(Boolean(initialValues?.customIconUrl));
	const [fileError, setFileError] = useState<string | null>(null);
	const [color, setColor] = useState(() => {
		const initialColor = initialValues?.customColor;
		return initialColor && /^#[0-9a-f]{6}$/i.test(initialColor)
			? initialColor.toLowerCase()
			: DEFAULT_SKILL_COLOR;
	});
	const { light, dark } = resolveSkillIconColors(color);
	const editing = Boolean(initialValues);

	return (
		<AdminActionForm
			action={action}
			buttons={
				<div className="flex items-center gap-3 pt-4">
					<Button type="submit" disabled={useCustomIcon && Boolean(fileError)}>
						{editing ? (
							<Save data-icon="inline-start" />
						) : (
							<Plus data-icon="inline-start" />
						)}
						{editing ? 'Guardar cambios' : 'Crear habilidad'}
					</Button>
					<Button type="button" variant="outline" asChild>
						<Link href="/dashboard/skills">Cancelar</Link>
					</Button>
				</div>
			}
			fieldLabels={SKILL_FIELDS}
			fieldsetClassName="flex min-w-0 flex-col gap-6"
		>
			<div className="flex flex-col gap-2">
				<Label htmlFor="name">Nombre</Label>
				<Input
					type="text"
					name="name"
					id="name"
					placeholder="Ej: TypeScript, React, PostgreSQL…"
					defaultValue={initialValues?.name}
					required
					autoComplete="off"
				/>
			</div>

			<div className="flex flex-col gap-2">
				<Label htmlFor="type">Categoría</Label>
				<select
					name="type"
					id="type"
					defaultValue={initialValues?.type ?? 'fullstack'}
					className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring"
					required
				>
					<option value="fullstack">Full Stack</option>
					<option value="frontend">Frontend</option>
					<option value="backend">Backend</option>
					<option value="database">Base de datos</option>
					<option value="devops">DevOps</option>
					<option value="practices">Buenas prácticas</option>
					<option value="tools">Herramientas</option>
					<option value="other">Otro</option>
				</select>
			</div>

			<div className="flex items-center justify-between gap-4">
				<div className="flex flex-col gap-1">
					<Label htmlFor="useCustomIcon">Usar icono personalizado</Label>
					<p id="customIconDescription" className="text-xs text-muted-foreground">
						Sube un SVG si el icono no está disponible en la biblioteca.
					</p>
				</div>
				<Switch
					id="useCustomIcon"
					name="useCustomIcon"
					checked={useCustomIcon}
					onCheckedChange={setUseCustomIcon}
					aria-describedby="customIconDescription"
				/>
			</div>

			<div hidden={useCustomIcon}>
				<div className="flex flex-col gap-2">
					<Label htmlFor="icon">Icono</Label>
					<IconPicker fullName={initialValues?.icon ?? undefined} />
				</div>
			</div>

			<div hidden={!useCustomIcon}>
				<CustomIconUpload
					disabled={!useCustomIcon}
					savedIconUrl={initialValues?.customIconUrl}
					preview={customIconPreview}
					onError={setFileError}
				/>
			</div>

			<div className="flex flex-col gap-2">
				<Label htmlFor="url">URL</Label>
				<Input
					type="url"
					name="url"
					id="url"
					placeholder="https://…"
					defaultValue={initialValues?.url ?? ''}
					autoComplete="off"
				/>
				<p className="text-xs text-muted-foreground">
					Enlace a la documentación oficial o sitio web (opcional)
				</p>
			</div>

			<div className="flex items-center justify-between gap-4">
				<div className="flex flex-col gap-1">
					<Label htmlFor="useColor">Usar color personalizado</Label>
					<p id="skillColorDescription" className="text-xs text-muted-foreground">
						Aplica un color personalizado al icono en la tarjeta de experiencia.
					</p>
				</div>
				<Switch
					id="useColor"
					name="useColor"
					checked={useColor}
					onCheckedChange={setUseColor}
					aria-describedby="skillColorDescription"
				/>
			</div>

			{useColor ? (
				<div className="flex flex-col gap-2">
					<Label htmlFor="customColor">Color del icono</Label>
					<ColorPickerField
						name="customColor"
						label="Seleccionar color del icono"
						value={color}
						onChange={setColor}
					/>
					<p className="text-xs text-muted-foreground">
						El color se ajustará automáticamente para mantener un contraste mínimo de
						3:1 en cada tema.
					</p>
					<div className="grid grid-cols-2 gap-3">
						<div className="flex min-w-0 flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">
								Tema claro
							</span>
							<div
								role="img"
								aria-label={`Vista previa del color en tema claro ${light}`}
								className="h-9 w-full rounded-md border border-border"
								style={{ backgroundColor: light }}
							/>
						</div>
						<div className="flex min-w-0 flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">
								Tema oscuro
							</span>
							<div
								role="img"
								aria-label={`Vista previa del color en tema oscuro ${dark}`}
								className="h-9 w-full rounded-md border border-border"
								style={{ backgroundColor: dark }}
							/>
						</div>
					</div>
				</div>
			) : null}
		</AdminActionForm>
	);
}
