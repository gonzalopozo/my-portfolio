'use server';

import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { employmentHistory, siteSettings } from '@/db/schema/portfolio';
import { PUBLIC_SETTINGS_CACHE_TAG } from '@/lib/cache-tags';
import { requireAdmin } from '@/lib/admin';
import { unexpectedActionFailure, validationFailure } from '@/lib/actions/errors';
import type { AdminActionResult } from '@/lib/actions/result';
import { formDataInput } from '@/lib/actions/form-data';
import { eq } from 'drizzle-orm/sql';
import { revalidatePath, updateTag } from 'next/cache';
import { settingsSchema } from '@/lib/schemas/settings';

const settingsFormInput = formDataInput(settingsSchema, (formData) => ({
	isEmployed: formData.get('isEmployed') ?? undefined,
	resumeUrl: formData.get('resumeUrl') ?? undefined,
	statusMessage: formData.get('statusMessage') ?? undefined,
}));

export async function updateSiteSettings(formData: FormData): Promise<AdminActionResult> {
	try {
		await requireAdmin();
		const parsed = settingsFormInput.safeParse(formData);
		if (!parsed.success) return validationFailure(parsed.error);

		const { isEmployed, resumeUrl, statusMessage } = parsed.data;

		await observeOperation('cms.settings.mutate', () =>
			db.transaction(async (tx) => {
				const [existingSettings] = await tx.select().from(siteSettings).limit(1);

				if (!existingSettings) throw new Error('Settings not found.');
				if (existingSettings.isEmployed !== isEmployed) {
					await tx.insert(employmentHistory).values({
						isEmployed,
					});
				}

				await tx
					.update(siteSettings)
					.set({
						isEmployed,
						resumeUrl: resumeUrl ?? '',
						statusMessage: statusMessage ?? null,
					})
					.where(eq(siteSettings.id, existingSettings.id));
			}),
		);

		updateTag(PUBLIC_SETTINGS_CACHE_TAG);
		revalidatePath('/');
		revalidatePath('/dashboard/settings');
		return {};
	} catch (error) {
		return unexpectedActionFailure(error);
	}
}
