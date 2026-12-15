// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { notFound, redirect } from 'next/navigation';

const mocks = vi.hoisted(() => ({
	requireAdmin: vi.fn(),
	requireAdminPage: vi.fn(),
	select: vi.fn(),
	insert: vi.fn(),
	update: vi.fn(),
	delete: vi.fn(),
	findMany: vi.fn(),
	findFirst: vi.fn(),
	put: vi.fn(),
	del: vi.fn(),
	updateTag: vi.fn(),
	getMusicSnapshot: vi.fn(),
	reportCaughtFailure: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin', () => ({
	requireAdmin: mocks.requireAdmin,
	requireAdminPage: mocks.requireAdminPage,
}));
vi.mock('@/lib/observability/caught', () => ({
	reportCaughtFailure: mocks.reportCaughtFailure,
}));
vi.mock('@/lib/queries/music', () => ({ getMusicSnapshot: mocks.getMusicSnapshot }));
vi.mock('@/db', () => ({
	db: {
		select: mocks.select,
		insert: mocks.insert,
		update: mocks.update,
		delete: mocks.delete,
		query: {
			projects: { findMany: mocks.findMany, findFirst: mocks.findFirst },
			siteSettings: { findFirst: mocks.findFirst },
		},
	},
}));
vi.mock('@vercel/blob', () => ({ put: mocks.put, del: mocks.del }));
vi.mock('next/cache', () => ({
	updateTag: mocks.updateTag,
	revalidatePath: vi.fn(),
	cacheLife: vi.fn(),
	cacheTag: vi.fn(),
}));

import {
	createProject,
	updateProject,
	deleteProject,
	updateProjectOrder,
	refreshProjectOgImage,
} from '@/lib/actions/projects';
import {
	createExperience,
	updateExperience,
	deleteExperience,
	retryExperienceLogo,
} from '@/lib/actions/experiences';
import { createSkill, updateSkill, deleteSkill } from '@/lib/actions/skills';
import {
	createSocialLink,
	updateSocialLink,
	deleteSocialLink,
	updateSocialLinkOrder,
} from '@/lib/actions/social-links';
import { updateSiteSettings } from '@/lib/actions/settings';
import { refreshMusicStatus } from '@/lib/actions/music-status';
import { unexpectedActionFailure } from '@/lib/actions/errors';
import { getProjects, getProjectById } from '@/lib/queries/projects';
import { getSiteSettings } from '@/lib/queries/settings';

beforeEach(() => {
	vi.clearAllMocks();
	mocks.requireAdmin.mockRejectedValue(new Error('Access denied.'));
	mocks.requireAdminPage.mockRejectedValue(new Error('Access denied.'));
});

describe('administrative operation boundaries', () => {
	function mutationCalls(form: FormData) {
		return [
			() => createProject(form),
			() => updateProject(1, form),
			() => deleteProject(1),
			() => updateProjectOrder({ projectId: 1, newOrder: 1 }),
			() => refreshProjectOgImage(1),
			() => createExperience(form),
			() => updateExperience(1, form),
			() => deleteExperience(1),
			() => retryExperienceLogo(1),
			() => createSkill(form),
			() => updateSkill(1, form),
			() => deleteSkill(1),
			() => createSocialLink(form),
			() => updateSocialLink(1, form),
			() => deleteSocialLink(1),
			() => updateSocialLinkOrder({ socialLinkId: 1, newOrder: 1 }),
			() => updateSiteSettings(form),
			() => refreshMusicStatus(),
		];
	}

	function expectNoSideEffects() {
		for (const dependency of [
			mocks.select,
			mocks.insert,
			mocks.update,
			mocks.delete,
			mocks.put,
			mocks.del,
			mocks.updateTag,
			mocks.getMusicSnapshot,
		]) {
			expect(dependency).not.toHaveBeenCalled();
		}
	}

	it('rejects all non-admin mutations before form validation or side effects', async () => {
		const form = new FormData();
		const readField = vi.spyOn(form, 'get');
		const operations = mutationCalls(form);
		for (const operation of operations) {
			await expect(operation()).resolves.toEqual({
				serverError: 'No se pudo completar la operación. Inténtalo de nuevo.',
			});
		}
		expect(mocks.requireAdmin).toHaveBeenCalledTimes(operations.length);
		expect(readField).not.toHaveBeenCalled();
		expectNoSideEffects();
	});

	it('redirects every unauthenticated mutation to login before validation and side effects', async () => {
		mocks.requireAdmin.mockImplementation(async () => redirect('/login'));
		const form = new FormData();
		const readField = vi.spyOn(form, 'get');
		for (const operation of mutationCalls(form)) {
			await expect(operation()).rejects.toMatchObject({
				digest: expect.stringContaining('/login'),
			});
		}
		expect(readField).not.toHaveBeenCalled();
		expect(mocks.reportCaughtFailure).not.toHaveBeenCalled();
		expectNoSideEffects();
	});

	it('reports unexpected failures without disclosing their details', () => {
		expect(unexpectedActionFailure(new Error('private database details'))).toEqual({
			serverError: 'No se pudo completar la operación. Inténtalo de nuevo.',
		});
		expect(mocks.reportCaughtFailure).toHaveBeenCalledExactlyOnceWith(
			'cms.action',
			'unexpected_error',
			expect.any(String),
		);
	});

	it('lets Next.js handle not-found signals without reporting them as failures', async () => {
		mocks.requireAdmin.mockImplementation(async () => notFound());
		await expect(deleteProject(1)).rejects.toMatchObject({
			digest: expect.stringContaining('404'),
		});
		expect(mocks.reportCaughtFailure).not.toHaveBeenCalled();
		expectNoSideEffects();
	});
	it('rejects private query entrypoints independently of page guards', async () => {
		for (const operation of [
			() => getProjects(),
			() => getProjectById(1),
			() => getSiteSettings(),
		]) {
			await expect(operation()).rejects.toThrow('Access denied.');
		}
		expect(mocks.findMany).not.toHaveBeenCalled();
		expect(mocks.findFirst).not.toHaveBeenCalled();
	});
	it('rejects invalid authorized form data before querying or writing', async () => {
		mocks.requireAdmin.mockResolvedValue({ user: { id: 'admin' } });
		expect((await createProject(new FormData())).validationErrors).toBeDefined();
		expect((await createExperience(new FormData())).validationErrors).toBeDefined();
		const settings = new FormData();
		settings.set('resumeUrl', 'javascript:alert(1)');
		expect((await updateSiteSettings(settings)).validationErrors).toBeDefined();
		expect(mocks.select).not.toHaveBeenCalled();
		expect(mocks.insert).not.toHaveBeenCalled();
		expect(mocks.update).not.toHaveBeenCalled();
	});

	it('reports multiple validation issues and rejects invalid bound IDs before writes', async () => {
		mocks.requireAdmin.mockResolvedValue({ user: { id: 'admin' } });
		const experience = new FormData();
		experience.set('role', 'Developer');
		experience.set('company', 'Example');
		experience.set('description', 'Experience fixture');
		experience.set('companyLogo', 'http://example.test/logo.svg');
		experience.set('startDate', '2025-02-01');
		experience.set('endDate', '2025-01-01');

		expect((await createExperience(experience)).validationErrors).toMatchObject({
			companyLogo: { _errors: ['Usa una URL que empiece por https://.'] },
			endDate: { _errors: ['Debe ser igual o posterior a la fecha de inicio.'] },
		});
		expect((await updateExperience(-1, experience)).validationErrors).toMatchObject({
			endDate: { _errors: ['Debe ser igual o posterior a la fecha de inicio.'] },
		});
		experience.delete('companyLogo');
		experience.set('endDate', '2025-03-01');
		expect((await updateExperience(-1, experience)).serverError).toBe(
			'No se pudo completar la operación. Inténtalo de nuevo.',
		);
		expect(mocks.select).not.toHaveBeenCalled();
		expect(mocks.insert).not.toHaveBeenCalled();
		expect(mocks.update).not.toHaveBeenCalled();
		expect(mocks.updateTag).not.toHaveBeenCalled();
	});
});
