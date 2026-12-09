'use server';

import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { skills } from '@/db/schema/portfolio';
import { PUBLIC_EXPERIENCES_CACHE_TAG, PUBLIC_PROJECTS_CACHE_TAG } from '@/lib/cache-tags';
import { entityIdSchema } from '@/lib/schemas/common';
import { z } from '@/lib/zod';
import { skillSchema } from '@/lib/schemas/skills';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure, validationFailure } from '@/lib/actions/errors';
import { ADMIN_ACTION_ERROR, type AdminActionResult } from '@/lib/actions/result';
import { formDataInput } from '@/lib/actions/form-data';
import {
	deleteSkillIcon,
	prepareSkillIconUpload,
	uploadSkillIcon,
} from '@/lib/skill-icons/storage';
import { SkillIconValidationError } from '@/lib/skill-icons/svg';
import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';

const MISSING_CUSTOM_ICON = 'Selecciona un archivo SVG para el icono personalizado.';

const skillFormFields = skillSchema.safeExtend({
	customIcon: z.union([z.string(), z.instanceof(File)]).optional(),
});

const skillFormInput = formDataInput(skillFormFields, (formData) => ({
	name: formData.get('name') ?? undefined,
	type: formData.get('type') ?? undefined,
	icon: formData.get('icon') ?? undefined,
	useCustomIcon: formData.get('useCustomIcon') ?? undefined,
	url: formData.get('url') ?? undefined,
	useColor: formData.get('useColor') ?? undefined,
	customColor: formData.get('customColor') ?? undefined,
	customIcon: formData.get('customIcon') ?? undefined,
}));

async function prepareCustomIcon(file: File | string | undefined) {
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

export async function createSkill(formData: FormData): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsed = skillFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);

		let customIconUrl: string | null = null;
		const { useCustomIcon, customIcon, ...data } = parsed.data;
		try {
			if (useCustomIcon) {
				const replacement = await prepareCustomIcon(customIcon);
				if (!replacement) {
					return { validationErrors: { customIcon: { _errors: [MISSING_CUSTOM_ICON] } } };
				}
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
			if (error instanceof SkillIconValidationError) {
				return { validationErrors: { customIcon: { _errors: [error.message] } } };
			}
			throw error;
		}

		updatePublicSkillTags();
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect('/dashboard/skills');
}

export async function updateSkill(id: number, formData: FormData): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsed = skillFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);

		let previousIconUrl: string | null = null;
		let customIconUrl: string | null = null;
		let saved: boolean;
		const { useCustomIcon, customIcon, ...data } = parsed.data;
		try {
			const replacement = useCustomIcon ? await prepareCustomIcon(customIcon) : undefined;
			if (!entityIdSchema.safeParse(id).success) return { serverError: ADMIN_ACTION_ERROR };
			const [existing] = await db
				.select({ customIconUrl: skills.customIconUrl })
				.from(skills)
				.where(eq(skills.id, id));
			if (!existing) return { serverError: 'La habilidad ya no existe.' };
			previousIconUrl = existing.customIconUrl;
			if (replacement) customIconUrl = await uploadSkillIcon(replacement);
			else if (useCustomIcon) {
				if (!previousIconUrl) {
					return { validationErrors: { customIcon: { _errors: [MISSING_CUSTOM_ICON] } } };
				}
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
			saved = updated.length > 0;
		} catch (error) {
			if (customIconUrl && customIconUrl !== previousIconUrl)
				await deleteSkillIcon(customIconUrl);
			if (error instanceof SkillIconValidationError) {
				return { validationErrors: { customIcon: { _errors: [error.message] } } };
			}
			throw error;
		}
		if (!saved) {
			if (customIconUrl && customIconUrl !== previousIconUrl)
				await deleteSkillIcon(customIconUrl);
			return {
				serverError: 'La habilidad ha cambiado. Recarga la página e inténtalo de nuevo.',
			};
		}
		if (previousIconUrl !== customIconUrl) await deleteSkillIcon(previousIconUrl);

		updatePublicSkillTags();
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect('/dashboard/skills');
}

export async function deleteSkill(id: number): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsedId = entityIdSchema.safeParse(id);
		if (!parsedId.success) return validationFailure(parsedId.error);

		const deleted = await observeOperation('cms.skills.delete', () =>
			db
				.delete(skills)
				.where(eq(skills.id, id))
				.returning({ customIconUrl: skills.customIconUrl }),
		);
		if (deleted[0]) await deleteSkillIcon(deleted[0].customIconUrl);

		updatePublicSkillTags();
		revalidatePath('/dashboard/skills');
		return {};
	} catch (error) {
		return unexpectedActionFailure(error);
	}
}
