'use server';

import { z } from '@/lib/zod';
import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { socialLinks } from '@/db/schema/portfolio';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure, validationFailure } from '@/lib/actions/errors';
import { ADMIN_ACTION_ERROR, type AdminActionResult } from '@/lib/actions/result';
import { formDataInput } from '@/lib/actions/form-data';
import { asc, eq, sql } from 'drizzle-orm';
import { PUBLIC_SOCIAL_LINKS_CACHE_TAG } from '@/lib/cache-tags';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { socialLinkSchema } from '@/lib/schemas/social-links';
import { entityIdSchema } from '@/lib/schemas/common';

const socialLinkFormInput = formDataInput(socialLinkSchema, (formData) => ({
	name: formData.get('name') ?? undefined,
	url: formData.get('url') ?? undefined,
	icon: formData.get('icon') ?? undefined,
	color: formData.get('color') ?? undefined,
}));

export async function createSocialLink(formData: FormData): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsed = socialLinkFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);

		await observeOperation('cms.social_links.create', async () => {
			const [result] = await db
				.select({ maxOrder: sql<number>`COALESCE(MAX(${socialLinks.order}), 0)` })
				.from(socialLinks);

			await db.insert(socialLinks).values({
				...parsed.data,
				url: parsed.data.url ?? '',
				icon: parsed.data.icon ?? null,
				order: result.maxOrder + 1,
			});
		});

		updateTag(PUBLIC_SOCIAL_LINKS_CACHE_TAG);
		revalidatePath('/');
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect('/dashboard/social-links');
}

export async function updateSocialLink(id: number, formData: FormData): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsed = socialLinkFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);
		if (!entityIdSchema.safeParse(id).success) return { serverError: ADMIN_ACTION_ERROR };

		await observeOperation('cms.social_links.update', () =>
			db
				.update(socialLinks)
				.set({ ...parsed.data, url: parsed.data.url ?? '', icon: parsed.data.icon ?? null })
				.where(eq(socialLinks.id, id)),
		);

		updateTag(PUBLIC_SOCIAL_LINKS_CACHE_TAG);
		revalidatePath('/');
	} catch (error) {
		return unexpectedActionFailure(error);
	}
	redirect('/dashboard/social-links');
}

export async function deleteSocialLink(id: number): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsedId = entityIdSchema.safeParse(id);
		if (!parsedId.success) return validationFailure(parsedId.error);

		await observeOperation('cms.social_links.delete', () =>
			db.delete(socialLinks).where(eq(socialLinks.id, id)),
		);

		updateTag(PUBLIC_SOCIAL_LINKS_CACHE_TAG);
		revalidatePath('/');
		revalidatePath('/dashboard/social-links');
		return {};
	} catch (error) {
		return unexpectedActionFailure(error);
	}
}

const socialLinkOrderInput = z.object({ socialLinkId: entityIdSchema, newOrder: entityIdSchema });

/**
 * Move a link to a one-based position and close ordering gaps atomically.
 * Invalidate the public links cache and refresh the dashboard after saving.
 *
 * @returns A result whose data is the link name, or an empty string for an unchanged position.
 * @throws Redirects to /login if unauthenticated.
 */
export async function updateSocialLinkOrder(
	input: z.input<typeof socialLinkOrderInput>,
): Promise<AdminActionResult<string>> {
	try {
		await requireAdmin();
		const parsed = socialLinkOrderInput.safeParse(input);
		if (!parsed.success) return validationFailure(parsed.error);
		const { socialLinkId, newOrder } = parsed.data;

		const name = await observeOperation('cms.social-links.mutate', () =>
			db.transaction(async (tx) => {
				const links = await tx
					.select({
						id: socialLinks.id,
						name: socialLinks.name,
						order: socialLinks.order,
					})
					.from(socialLinks)
					.orderBy(asc(socialLinks.order), asc(socialLinks.id));
				const oldIndex = links.findIndex((link) => link.id === socialLinkId);
				if (oldIndex === -1) return { error: 'No se encontró el enlace.' };
				if (newOrder > links.length)
					return { error: 'La posición está fuera de la lista.' };
				if (oldIndex === newOrder - 1) return '';

				const [moved] = links.splice(oldIndex, 1);
				links.splice(newOrder - 1, 0, moved);

				for (const [index, link] of links.entries()) {
					const order = index + 1;
					if (link.order === order) continue;
					// Keep writes ordered on the same database transaction.
					// eslint-disable-next-line react-doctor/async-await-in-loop
					await tx.update(socialLinks).set({ order }).where(eq(socialLinks.id, link.id));
				}

				return moved.name;
			}),
		);

		if (typeof name !== 'string') return { serverError: name.error };
		if (name) {
			updateTag(PUBLIC_SOCIAL_LINKS_CACHE_TAG);
			revalidatePath('/');
			revalidatePath('/dashboard/social-links');
		}

		return { data: name };
	} catch (error) {
		return unexpectedActionFailure(error);
	}
}
