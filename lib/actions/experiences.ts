'use server';

import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { experiences, experienceSkills } from '@/db/schema/portfolio';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure, validationFailure } from '@/lib/actions/errors';
import { ADMIN_ACTION_ERROR, type AdminActionResult } from '@/lib/actions/result';
import { formDataInput } from '@/lib/actions/form-data';
import { experienceSchema } from '@/lib/schemas/experiences';
import { entityIdSchema } from '@/lib/schemas/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { revalidatePath, updateTag } from 'next/cache';
import { PUBLIC_EXPERIENCES_CACHE_TAG } from '@/lib/cache-tags';
import {
	experienceLogoColumns,
	importExperienceLogo,
	nextExperienceRevision,
	recordExperienceLogoCleanup,
} from '@/lib/experience-logo';
import { experienceDashboardRedirect } from '@/lib/experience-logo-feedback';

const experienceFormInput = formDataInput(experienceSchema, (formData) => ({
	role: formData.get('role') ?? undefined,
	company: formData.get('company') ?? undefined,
	companyUrl: formData.get('companyUrl') ?? undefined,
	companyLogo:
		formData.get('logoAction') === 'remove'
			? undefined
			: (formData.get('companyLogo') ?? undefined),
	logoAction: formData.get('logoAction') ?? undefined,
	description: formData.get('description') ?? undefined,
	startDate: formData.get('startDate') ?? undefined,
	endDate: formData.get('endDate') ?? undefined,
	location: formData.get('location') ?? undefined,
	googleMapsUrl: formData.get('googleMapsUrl') ?? undefined,
	skillIds: formData.getAll('skillIds'),
}));

function invalidateExperiences() {
	updateTag(PUBLIC_EXPERIENCES_CACHE_TAG);
	revalidatePath('/');
	revalidatePath('/dashboard/experiences');
}

export async function createExperience(formData: FormData): Promise<AdminActionResult> {
	let destination: string;
	try {
		await requireAdmin();
		const parsed = experienceFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);

		const { skillIds, logoAction, companyLogo, ...fields } = parsed.data;
		if (logoAction) return { serverError: ADMIN_ACTION_ERROR };

		const experience = await observeOperation('cms.experiences.mutate', () =>
			db.transaction(async (tx) => {
				const [result] = await tx
					.select({ maxOrder: sql<number>`COALESCE(MAX(${experiences.order}), 0)` })
					.from(experiences);
				const [created] = await tx
					.insert(experiences)
					.values({
						...fields,
						companyLogo: companyLogo ?? null,
						order: result.maxOrder + 1,
					})
					.returning(experienceLogoColumns);
				if (skillIds.length) {
					await tx
						.insert(experienceSkills)
						.values(skillIds.map((skillId) => ({ experienceId: created.id, skillId })));
				}
				return created;
			}),
		);

		const outcome = await importExperienceLogo(experience);
		invalidateExperiences();
		destination = experienceDashboardRedirect(experience.id, 'create', outcome);
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect(destination);
}

export async function updateExperience(id: number, formData: FormData): Promise<AdminActionResult> {
	let destination: string;
	try {
		await requireAdmin();
		const parsed = experienceFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);
		if (!entityIdSchema.safeParse(id).success) return { serverError: ADMIN_ACTION_ERROR };

		const {
			skillIds,
			logoAction,
			companyLogo,
			companyUrl,
			location,
			googleMapsUrl,
			startDate,
			endDate,
			...fields
		} = parsed.data;

		const experience = await observeOperation('cms.experiences.mutate', () =>
			db.transaction(async (tx) => {
				const [updated] = await tx
					.update(experiences)
					.set({
						...fields,
						companyUrl: companyUrl ?? null,
						companyLogo: companyLogo ?? null,
						location: location ?? null,
						googleMapsUrl: googleMapsUrl ?? null,
						startDate: startDate ?? null,
						endDate: endDate ?? null,
						updatedAt: nextExperienceRevision(),
					})
					.where(eq(experiences.id, id))
					.returning(experienceLogoColumns);
				if (!updated) throw new Error('Experience not found.');

				if (
					!companyLogo &&
					(updated.companyLogoBlobUrl || updated.companyLogoImportedFrom)
				) {
					await tx
						.update(experiences)
						.set({
							companyLogoBlobUrl: null,
							companyLogoImportedFrom: null,
							updatedAt: experiences.updatedAt,
						})
						.where(eq(experiences.id, id));
					await recordExperienceLogoCleanup(tx, id, updated.companyLogoBlobUrl);
				}

				const previousSkills = await tx.query.experienceSkills.findMany({
					where: eq(experienceSkills.experienceId, id),
					columns: { skillId: true },
				});
				const previousIds = new Set(previousSkills.map(({ skillId }) => skillId));
				const nextIds = new Set(skillIds);
				const added = skillIds.filter((skillId) => !previousIds.has(skillId));
				const removed = previousSkills
					.map(({ skillId }) => skillId)
					.filter((skillId) => !nextIds.has(skillId));

				if (added.length) {
					await tx
						.insert(experienceSkills)
						.values(added.map((skillId) => ({ experienceId: id, skillId })));
				}
				if (removed.length) {
					await tx
						.delete(experienceSkills)
						.where(
							and(
								eq(experienceSkills.experienceId, id),
								inArray(experienceSkills.skillId, removed),
							),
						);
				}
				return updated;
			}),
		);

		const outcome = await importExperienceLogo(experience, logoAction === 'refresh');
		invalidateExperiences();
		destination = experienceDashboardRedirect(id, 'update', outcome);
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect(destination);
}

export async function retryExperienceLogo(id: number): Promise<AdminActionResult> {
	let destination: string;
	try {
		await requireAdmin();
		if (!entityIdSchema.safeParse(id).success) return { serverError: ADMIN_ACTION_ERROR };

		const [experience] = await db
			.update(experiences)
			.set({ updatedAt: nextExperienceRevision() })
			.where(eq(experiences.id, id))
			.returning(experienceLogoColumns);
		if (!experience) return { serverError: ADMIN_ACTION_ERROR };

		const outcome = await importExperienceLogo(experience, true);
		invalidateExperiences();
		destination = experienceDashboardRedirect(id, 'retry', outcome);
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect(destination);
}

export async function deleteExperience(id: number): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsedId = entityIdSchema.safeParse(id);
		if (!parsedId.success) return validationFailure(parsedId.error);

		await observeOperation('cms.experiences.delete', () =>
			db.transaction(async (tx) => {
				const [deleted] = await tx
					.delete(experiences)
					.where(eq(experiences.id, id))
					.returning({ logo: experiences.companyLogoBlobUrl });
				if (deleted) await recordExperienceLogoCleanup(tx, id, deleted.logo);
			}),
		);

		invalidateExperiences();
		return {};
	} catch (error) {
		return unexpectedActionFailure(error);
	}
}
