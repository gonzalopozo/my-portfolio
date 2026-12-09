import 'server-only';
import { observeOperation } from '@/lib/observability/operation';
import { requireAdminPage } from '@/lib/admin';
import { cacheLife, cacheTag } from 'next/cache';
import { db } from '@/db';
import { projects } from '@/db/schema/portfolio';
import { asc, eq } from 'drizzle-orm';
import { PUBLIC_PROJECTS_CACHE_TAG } from '@/lib/cache-tags';
import type { ProjectInfo, PublicProjectInfo } from '@/lib/types';
import { entityIdSchema } from '@/lib/schemas/common';

const projectRelations = {
	projectSkills: {
		columns: {},
		with: {
			skill: {
				columns: { id: true, name: true, icon: true, customIconUrl: true },
			},
		},
	},
} as const;
const projectOrder = [asc(projects.order), asc(projects.id)];

export async function getProjects(): Promise<ProjectInfo[]> {
	await requireAdminPage();
	return await observeOperation('db.projects.read.admin', () =>
		db.query.projects.findMany({
			columns: { ogImageBlurDataUrl: false },
			with: projectRelations,
			orderBy: projectOrder,
		}),
	);
}

export async function getPublicProjects(): Promise<PublicProjectInfo[]> {
	'use cache';
	cacheLife('hours');
	cacheTag(PUBLIC_PROJECTS_CACHE_TAG);

	return await observeOperation('db.projects.read.public', () =>
		db.query.projects.findMany({ with: projectRelations, orderBy: projectOrder }),
	);
}

export async function getProjectById(id: number): Promise<ProjectInfo | undefined> {
	await requireAdminPage();
	if (!entityIdSchema.safeParse(id).success) return undefined;
	return await db.query.projects.findFirst({
		where: eq(projects.id, id),
		columns: { ogImageBlurDataUrl: false },
		with: projectRelations,
	});
}
