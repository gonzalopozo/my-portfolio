'use server';

import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { skills } from '@/db/schema/portfolio';
import { PUBLIC_EXPERIENCES_CACHE_TAG, PUBLIC_PROJECTS_CACHE_TAG } from '@/lib/cache-tags';
import { entityIdSchema } from '@/lib/schemas/common';
import { skillSchema } from '@/lib/schemas/skills';
import { requireAdmin } from '@/lib/admin';
import {
	deleteSkillIcon,
	prepareSkillIconUpload,
	uploadSkillIcon,
} from '@/lib/skill-icons/storage';
import { SkillIconValidationError } from '@/lib/skill-icons/svg';
import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';

export type SkillActionState = { error: string | null };

const MISSING_CUSTOM_ICON = 'Selecciona un archivo SVG para el icono personalizado.';

function parseSkill(formData: FormData) {
	if (!(formData instanceof FormData)) return;

	return skillSchema.safeParse({
		name: formData.get('name') ?? undefined,
		type: formData.get('type') ?? undefined,
		icon: formData.get('icon') ?? undefined,
		useCustomIcon: formData.get('useCustomIcon') ?? undefined,
		url: formData.get('url') ?? undefined,
		useColor: formData.get('useColor') ?? undefined,
		customColor: formData.get('customColor') ?? undefined,
	});
}

async function prepareCustomIcon(file: FormDataEntryValue | undefined) {
	if (file === undefined) return;
	if (!(file instanceof File))
		throw new SkillIconValidationError('Selecciona un archivo SVG (.svg).');
	// React's action transport names an unselected empty file "blob" on the server.
	if (file.size === 0 && ['', 'blob'].includes(file.name)) return;
	return prepareSkillIconUpload(file);
}

function updatePublicSkillTags() {
	updateTag(PUBLIC_PROJECTS_CACHE_TAG);
	updateTag(PUBLIC_EXPERIENCES_CACHE_TAG);
	revalidatePath('/');
}

export async function createSkill(
	_previousState: SkillActionState,
	formData: FormData,
): Promise<SkillActionState> {
	await requireAdmin();

	const parsed = parseSkill(formData);
	if (!parsed?.success) return { error: 'Revisa los datos de la habilidad y el color.' };

	let customIconUrl: string | null = null;
	const { useCustomIcon, ...data } = parsed.data;
	try {
		if (useCustomIcon) {
			const replacement = await prepareCustomIcon(formData.get('customIcon') ?? undefined);
			if (!replacement) return { error: MISSING_CUSTOM_ICON };
			customIconUrl = await uploadSkillIcon(replacement);
		}
		await db.insert(skills).values({
			...data,
			customIconUrl,
			icon: data.icon ?? null,
			url: data.url ?? null,
		});
	} catch (error) {
		if (customIconUrl) await deleteSkillIcon(customIconUrl);
		if (error instanceof SkillIconValidationError) return { error: error.message };
		return { error: 'No se pudo crear la habilidad. Inténtalo de nuevo.' };
	}

	updatePublicSkillTags();
	redirect('/dashboard/skills');
}

export async function updateSkill(
	id: number,
	_previousState: SkillActionState,
	formData: FormData,
): Promise<SkillActionState> {
	await requireAdmin();

	const parsed = parseSkill(formData);
	if (!parsed?.success) return { error: 'Revisa los datos de la habilidad y el color.' };
	if (!entityIdSchema.safeParse(id).success) return { error: 'La habilidad no es válida.' };

	let previousIconUrl: string | null = null;
	let customIconUrl: string | null = null;
	const { useCustomIcon, ...data } = parsed.data;
	try {
		const replacement = useCustomIcon
			? await prepareCustomIcon(formData.get('customIcon') ?? undefined)
			: undefined;
		const [existing] = await db
			.select({ customIconUrl: skills.customIconUrl })
			.from(skills)
			.where(eq(skills.id, id));
		if (!existing) return { error: 'La habilidad ya no existe.' };
		previousIconUrl = existing.customIconUrl;
		if (replacement) customIconUrl = await uploadSkillIcon(replacement);
		else if (useCustomIcon) {
			if (!previousIconUrl) return { error: MISSING_CUSTOM_ICON };
			customIconUrl = previousIconUrl;
		}
		const updated = await db
			.update(skills)
			.set({
				...data,
				customIconUrl,
				icon: data.icon ?? null,
				url: data.url ?? null,
				customColor: data.useColor ? data.customColor : undefined,
			})
			// Avoid retaining or deleting a blob changed by a concurrent save.
			.where(
				and(
					eq(skills.id, id),
					previousIconUrl === null
						? isNull(skills.customIconUrl)
						: eq(skills.customIconUrl, previousIconUrl),
				),
			)
			.returning({ id: skills.id });
		if (updated.length === 0) {
			if (customIconUrl && customIconUrl !== previousIconUrl)
				await deleteSkillIcon(customIconUrl);
			return { error: 'La habilidad ha cambiado. Recarga la página e inténtalo de nuevo.' };
		}
	} catch (error) {
		if (customIconUrl && customIconUrl !== previousIconUrl)
			await deleteSkillIcon(customIconUrl);
		if (error instanceof SkillIconValidationError) return { error: error.message };
		return { error: 'No se pudo guardar la habilidad. Inténtalo de nuevo.' };
	}
	if (previousIconUrl !== customIconUrl) await deleteSkillIcon(previousIconUrl);

	updatePublicSkillTags();
	redirect('/dashboard/skills');
}

export async function deleteSkill(id: number) {
	await requireAdmin();
	if (!entityIdSchema.safeParse(id).success) return;

	const deleted = await observeOperation('cms.skills.delete', () =>
		db
			.delete(skills)
			.where(eq(skills.id, id))
			.returning({ customIconUrl: skills.customIconUrl }),
	);
	if (deleted[0]) await deleteSkillIcon(deleted[0].customIconUrl);

	updatePublicSkillTags();
	revalidatePath('/dashboard/skills');
}
