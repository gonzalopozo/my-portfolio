'use server';

import { db } from '@/db';
import { observeOperation } from '@/lib/observability/operation';
import { employmentHistory, siteSettings } from '@/db/schema/portfolio';
import { PUBLIC_SETTINGS_CACHE_TAG } from '@/lib/cache-tags';
import { requireAdmin } from '@/lib/admin';
import { eq } from 'drizzle-orm/sql';
import { revalidatePath, updateTag } from 'next/cache';
import { settingsSchema } from '@/lib/schemas/settings';

export async function updateSiteSettings(formData: FormData) {
	await requireAdmin();
	if (!(formData instanceof FormData)) throw new Error('Invalid settings data.');

	const result = settingsSchema.safeParse({
		isEmployed: formData.get('isEmployed') ?? undefined,
		resumeUrl: formData.get('resumeUrl') ?? undefined,
		statusMessage: formData.get('statusMessage') ?? undefined,
	});
	if (!result.success) throw new Error('Invalid settings data.');
	const { isEmployed, resumeUrl, statusMessage } = result.data;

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
}
