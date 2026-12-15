import 'server-only';
import { observeOperation } from '@/lib/observability/operation';
import { requireAdminPage } from '@/lib/admin';
import { cacheLife, cacheTag } from 'next/cache';
import { db } from '@/db';
import { PUBLIC_EXPERIENCES_CACHE_TAG } from '@/lib/cache-tags';
import type { ExperienceData, PublicExperienceData } from '@/lib/types';
import { getBlobPublicHostname } from '@/lib/blob-environment';
import { isExperienceLogoUrl } from '@/lib/security/blob-ownership';
import { entityIdSchema } from '@/lib/schemas/common';

const experienceSkills = {
	columns: {},
	with: {
		skill: {
			columns: { id: true, name: true, icon: true, customIconUrl: true },
		},
	},
} as const;

function validateHostedLogo<T extends PublicExperienceData>(experience: T): T {
	const url = experience.companyLogoBlobUrl;
	return {
		...experience,
		companyLogoBlobUrl:
			url && isExperienceLogoUrl(url, experience.id, getBlobPublicHostname()) ? url : null,
	};
}

export async function getExperiences(): Promise<ExperienceData[]> {
	await requireAdminPage();
	return await observeOperation('db.experiences.read', () =>
		db.query.experiences.findMany({
			with: { experienceSkills },
			orderBy: (experiences, { asc }) => [asc(experiences.order), asc(experiences.id)],
		}),
	);
}

export async function getPublicExperiences(): Promise<PublicExperienceData[]> {
	'use cache';
	cacheLife('hours');
	cacheTag(PUBLIC_EXPERIENCES_CACHE_TAG);

	const experiences = await observeOperation('db.experiences.read', () =>
		db.query.experiences.findMany({
			columns: { companyLogo: false, companyLogoImportedFrom: false },
			with: { experienceSkills },
			orderBy: (experiences, { asc }) => [asc(experiences.order), asc(experiences.id)],
		}),
	);
	return experiences.map(validateHostedLogo);
}

export async function getExperienceById(id: number): Promise<ExperienceData | undefined> {
	await requireAdminPage();
	if (!entityIdSchema.safeParse(id).success) return undefined;
	const experience = await db.query.experiences.findFirst({
		where: (experiences, { eq }) => eq(experiences.id, id),
		with: { experienceSkills },
	});
	return experience && validateHostedLogo(experience);
}
