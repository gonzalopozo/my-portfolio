import sharp from 'sharp';
import type * as NextNavigation from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SkillIconStorage from '@/lib/skill-icons/storage';
import type { openDatabase } from '../../db/client';
import { temporaryDatabase } from '../fixtures/database';
import {
	projects,
	projectSkills,
	experiences,
	experienceSkills,
	experienceLogoOperations,
	skills,
	siteSettings,
	employmentHistory,
	socialLinks,
} from '../../db/schema';
import { eq } from 'drizzle-orm';

const context = vi.hoisted(() => ({
	db: undefined as unknown as ReturnType<typeof openDatabase>['db'],
	allowed: true,
	downloadLogo: vi.fn(),
	putLogo: vi.fn(),
	deleteLogo: vi.fn(),
	updateTag: vi.fn(),
	revalidatePath: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({
	get db() {
		return context.db;
	},
}));
vi.mock('@/lib/admin', () => ({
	requireAdmin: async () => {
		if (!context.allowed) throw new Error('Access denied.');
	},
	requireAdminPage: async () => {
		if (!context.allowed) throw new Error('Access denied.');
	},
}));
vi.mock('next/cache', () => ({
	updateTag: context.updateTag,
	revalidatePath: context.revalidatePath,
	cacheTag: vi.fn(),
	cacheLife: vi.fn(),
}));
vi.mock('next/navigation', async (importOriginal) => ({
	...(await importOriginal<typeof NextNavigation>()),
	redirect: (path: string) => {
		throw new Error(`REDIRECT:${path}`);
	},
}));
vi.mock('@/lib/og-image/direct-image', () => ({ downloadRasterImage: context.downloadLogo }));
vi.mock('@/lib/blob', () => ({ put: context.putLogo, del: context.deleteLogo }));
vi.mock('@/lib/og-image', () => ({
	saveImageInVercelBlob: vi.fn(async () => ({
		ok: false,
		error: { code: 'no-source', stage: 'page-url', reference: 'synthetic-reference' },
	})),
	deleteOldImageInVercelBlob: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@/lib/skill-icons/storage', async (importOriginal) => ({
	...(await importOriginal<typeof SkillIconStorage>()),
	uploadSkillIcon: vi.fn(),
	deleteSkillIcon: vi.fn(async () => {}),
}));

import * as projectActions from '@/lib/actions/projects';
import * as experienceActions from '@/lib/actions/experiences';
import * as skillActions from '@/lib/actions/skills';
import * as socialActions from '@/lib/actions/social-links';
import { updateSiteSettings } from '@/lib/actions/settings';
import { reconcileExperienceLogos } from '@/lib/experience-logo';
import { PUBLIC_EXPERIENCES_CACHE_TAG } from '@/lib/cache-tags';
import { getProjects, getPublicProjects, getProjectById } from '@/lib/queries/projects';
import { getPublicExperiences, getExperienceById } from '@/lib/queries/experiences';
import {
	getPublicUsedSkills,
	getAllSkills,
	getSkillById,
	getSkillOptions,
} from '@/lib/queries/skills';
import {
	getPublicSocialLinks,
	getSocialLinks,
	getAllSocialLinks,
	getSocialLinkById,
} from '@/lib/queries/social-links';
import { getInfoAboutMe, getPublicInfoAboutMe } from '@/lib/queries/about-me';
import { getSiteSettings } from '@/lib/queries/settings';

let fixture: Awaited<ReturnType<typeof temporaryDatabase>>;
beforeEach(async () => {
	fixture = await temporaryDatabase();
	context.db = fixture.db;
	context.allowed = true;
	vi.clearAllMocks();
});
afterEach(async () => {
	await fixture.close();
});
function form(values: Record<string, string | string[]>) {
	const data = new FormData();
	for (const [name, value] of Object.entries(values))
		for (const item of Array.isArray(value) ? value : [value]) data.append(name, item);
	return data;
}
const projectForm = (extra: Record<string, string | string[]> = {}) =>
	form({
		title: 'Integration project',
		description: 'Real database mutation',
		status: 'active',
		skillIds: ['1'],
		...extra,
	});
const experienceForm = (extra: Record<string, string | string[]> = {}) =>
	form({
		role: 'Integration role',
		company: 'Fixture Company',
		description: 'Real database mutation',
		skillIds: ['1'],
		startDate: '2025-01-01',
		...extra,
	});

describe('CMS actions against complete migrated databases', () => {
	it('creates, updates, clears associations and deletes projects', async () => {
		await expect(projectActions.createProject(projectForm())).rejects.toThrow(
			'REDIRECT:/dashboard/projects',
		);
		const row = await fixture.db.query.projects.findFirst({
			where: eq(projects.title, 'Integration project'),
		});
		expect(row?.order).toBe(2);
		expect(
			(await getPublicProjects()).find((project) => project.id === row!.id)?.projectSkills,
		).toHaveLength(1);
		await expect(
			projectActions.updateProject(
				row!.id,
				projectForm({ title: 'Edited project', skillIds: [] }),
			),
		).rejects.toThrow('REDIRECT:/dashboard/projects');
		expect((await getProjectById(row!.id))?.title).toBe('Edited project');
		expect(
			await fixture.db
				.select()
				.from(projectSkills)
				.where(eq(projectSkills.projectId, row!.id)),
		).toEqual([]);
		await projectActions.deleteProject(row!.id);
		expect(await getProjectById(row!.id)).toBeUndefined();
		expect(context.updateTag).toHaveBeenCalled();
	});
	it('rolls back project creation and editing when a referenced skill is missing', async () => {
		await expect(
			projectActions.createProject(projectForm({ skillIds: ['999'] })),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		expect(await fixture.db.select().from(projects)).toHaveLength(1);
		await expect(
			projectActions.updateProject(1, projectForm({ skillIds: ['999'] })),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		expect((await getProjectById(1))?.title).toBe('Synthetic portfolio project');
		expect(context.updateTag).not.toHaveBeenCalled();
	});
	it('preserves image metadata on edits and selects the preview only for public cards', async () => {
		const url = 'https://example.com/project';
		const ogImageUrl = 'https://fixture.public.blob.vercel-storage.com/og-images/1-1.png';
		const ogImageBlurDataUrl = 'data:image/webp;base64,fixture';
		await fixture.db.update(projects).set({ url, ogImageUrl });
		await fixture.db.update(projects).set({ ogImageBlurDataUrl });
		await expect(projectActions.updateProject(1, projectForm({ url }))).rejects.toThrow(
			'REDIRECT:/dashboard/projects',
		);
		expect((await getPublicProjects())[0]).toMatchObject({ ogImageUrl, ogImageBlurDataUrl });
		expect((await getProjects())[0]).not.toHaveProperty('ogImageBlurDataUrl');
		expect(await getProjectById(1)).not.toHaveProperty('ogImageBlurDataUrl');
	});
	it('normalizes project ordering gaps atomically and rejects invalid positions', async () => {
		await fixture.db.update(projects).set({ order: 5 }).where(eq(projects.id, 1));
		await fixture.db
			.insert(projects)
			.values({ id: 2, title: 'Second', description: 'Fixture', order: 10 });
		const reordered = await projectActions.updateProjectOrder({ projectId: 2, newOrder: 1 });
		expect(reordered.data).toBe('Second');
		expect((await getPublicProjects()).map((row) => [row.id, row.order])).toEqual([
			[2, 1],
			[1, 2],
		]);
		const unchanged = await projectActions.updateProjectOrder({ projectId: 2, newOrder: 1 });
		expect(unchanged.data).toBe('');
		await expect(
			projectActions.updateProjectOrder({ projectId: 2, newOrder: 3 }),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		await expect(
			projectActions.updateProjectOrder({ projectId: 999, newOrder: 1 }),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		const invalidOrder = await projectActions.updateProjectOrder({
			projectId: -1,
			newOrder: 1,
		});
		expect(invalidOrder.validationErrors).toBeDefined();
	});
	it('creates, edits and removes experiences with actual relations', async () => {
		const googleMapsUrl = 'https://maps.app.goo.gl/fixture-madrid';
		await expect(
			experienceActions.createExperience(
				experienceForm({ location: 'Madrid', googleMapsUrl }),
			),
		).rejects.toThrow('REDIRECT:/dashboard/experiences');
		const row = await fixture.db.query.experiences.findFirst({
			where: eq(experiences.role, 'Integration role'),
		});
		expect(await getExperienceById(row!.id)).toMatchObject({
			companyLogo: null,
			companyLogoBlobUrl: null,
			companyLogoImportedFrom: null,
			location: 'Madrid',
			googleMapsUrl,
			experienceSkills: [{ skill: { id: 1 } }],
		});
		await expect(
			experienceActions.updateExperience(
				row!.id,
				experienceForm({ role: 'Edited role', skillIds: [] }),
			),
		).rejects.toThrow('REDIRECT:/dashboard/experiences');
		expect(
			(await getPublicExperiences()).find((row) => row.role === 'Edited role'),
		).toMatchObject({
			googleMapsUrl: null,
		});
		expect(
			await fixture.db
				.select()
				.from(experienceSkills)
				.where(eq(experienceSkills.experienceId, row!.id)),
		).toEqual([]);
		await experienceActions.deleteExperience(row!.id);
		expect(await getExperienceById(row!.id)).toBeUndefined();
	});
	it('rolls back experience data when association replacement fails', async () => {
		await expect(
			experienceActions.createExperience(experienceForm({ skillIds: ['999'] })),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		await expect(
			experienceActions.updateExperience(1, experienceForm({ skillIds: ['999'] })),
		).resolves.toMatchObject({ serverError: expect.any(String) });
		expect((await getExperienceById(1))?.role).toBe('Fixture Developer');
		expect(await fixture.db.select().from(experiences)).toHaveLength(1);
		await expect(
			experienceActions.updateExperience(999, experienceForm()),
		).resolves.toMatchObject({
			serverError: expect.any(String),
		});
	});
	it('writes employment history exactly once per transition and rolls it back on failure', async () => {
		const data = form({ resumeUrl: 'https://example.test/new.pdf', statusMessage: 'Updated' });
		await updateSiteSettings(data);
		await updateSiteSettings(data);
		expect(await fixture.db.select().from(employmentHistory)).toHaveLength(1);
		expect((await getPublicInfoAboutMe())?.isEmployed).toBe(false);
		await fixture.client.execute(
			"CREATE TRIGGER reject_settings BEFORE UPDATE ON site_settings BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;",
		);
		data.set('isEmployed', 'on');
		await expect(updateSiteSettings(data)).resolves.toMatchObject({
			serverError: expect.any(String),
		});
		expect(await fixture.db.select().from(employmentHistory)).toHaveLength(1);
		expect((await getSiteSettings())?.isEmployed).toBe(false);
	});
	it('clears saved settings when optional fields are blank', async () => {
		await updateSiteSettings(form({ resumeUrl: ' ', statusMessage: '' }));
		expect(await getSiteSettings()).toMatchObject({ resumeUrl: '', statusMessage: null });
	});
	it('creates, edits and deletes skills; deleting a skill clears both relation tables', async () => {
		const data = form({ name: 'New skill', type: 'frontend', icon: 'SiReact' });
		await expect(skillActions.createSkill(data)).rejects.toThrow('REDIRECT:');
		const row = await fixture.db.query.skills.findFirst({
			where: eq(skills.name, 'New skill'),
		});
		data.set('name', 'Updated skill');
		await expect(skillActions.updateSkill(row!.id, data)).rejects.toThrow('REDIRECT:');
		expect((await getSkillById(row!.id))?.name).toBe('Updated skill');
		await skillActions.deleteSkill(1);
		expect(await fixture.db.select().from(projectSkills)).toEqual([]);
		expect(await fixture.db.select().from(experienceSkills)).toEqual([]);
		await skillActions.deleteSkill(row!.id);
		expect(await getAllSkills()).toEqual([]);
	});
	it('creates, edits, orders and deletes social links', async () => {
		const data = form({ name: 'New link', url: 'https://example.test/new', color: '#123456' });
		await expect(socialActions.createSocialLink(data)).rejects.toThrow('REDIRECT:');
		const row = await fixture.db.query.socialLinks.findFirst({
			where: eq(socialLinks.name, 'New link'),
		});
		data.set('name', 'Updated link');
		await expect(socialActions.updateSocialLink(row!.id, data)).rejects.toThrow('REDIRECT:');
		await socialActions.updateSocialLinkOrder({ socialLinkId: row!.id, newOrder: 1 });
		expect((await getPublicSocialLinks())[0].name).toBe('Updated link');
		await socialActions.deleteSocialLink(row!.id);
		expect(await getSocialLinkById(row!.id)).toBeUndefined();
		expect(await getSocialLinks()).toHaveLength(1);
		expect(await getAllSocialLinks()).toHaveLength(1);
	});
	it('ranks used skills across both junctions and excludes unused records or records without icons', async () => {
		await fixture.db.insert(skills).values([
			{ id: 2, name: 'Unused', icon: 'SiReact' },
			{ id: 3, name: 'Without an icon' },
		]);
		await fixture.db.insert(projectSkills).values({ projectId: 1, skillId: 3 });
		expect((await getPublicUsedSkills()).map((row) => [row.id, row.usageCount])).toEqual([
			[1, 2],
		]);
		expect(await getSkillOptions()).toHaveLength(3);
		expect((await getPublicSocialLinks())[0]).not.toHaveProperty('createdAt');
		expect(await getPublicInfoAboutMe()).not.toHaveProperty('id');
	});
	it('rejects private query access and mutations independently of page/proxy checks', async () => {
		context.allowed = false;
		for (const operation of [
			() => getProjectById(1),
			() => getExperienceById(1),
			() => getSkillOptions(),
			() => getSiteSettings(),
			() => getInfoAboutMe(),
			() => getSocialLinks(),
		])
			await expect(operation()).rejects.toThrow('Access denied.');
		for (const operation of [
			() => projectActions.createProject(projectForm()),
			() => experienceActions.deleteExperience(1),
			() => skillActions.deleteSkill(1),
			() => socialActions.deleteSocialLink(1),
			() => updateSiteSettings(new FormData()),
		])
			await expect(operation()).resolves.toMatchObject({ serverError: expect.any(String) });
		expect(await fixture.db.select().from(projects)).toHaveLength(1);
		expect(await fixture.db.select().from(siteSettings)).toHaveLength(1);
		expect(context.updateTag).not.toHaveBeenCalled();
	});
});

describe('experience logo lifecycle', () => {
	const origin = 'https://fixture.public.blob.vercel-storage.com';
	const source = 'https://example.com/logo.png';
	const replacement = 'https://example.com/replacement.png';
	const dashboard = 'REDIRECT:/dashboard/experiences';

	beforeEach(async () => {
		vi.stubEnv('BLOB_PUBLIC_HOSTNAME', origin);
		vi.stubEnv('VERCEL_ENV', undefined);
		vi.stubEnv('APP_ENV', 'test');
		const bytes = await sharp({
			create: { width: 256, height: 128, channels: 4, background: '#c4465180' },
		})
			.png()
			.toBuffer();
		context.downloadLogo.mockReset().mockResolvedValue({ bytes });
		context.putLogo.mockReset().mockImplementation(async (path: string) => ({
			url: `${origin}/${path}`,
		}));
		context.deleteLogo.mockReset().mockResolvedValue(undefined);
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('creates with a logo after saving the experience and skills', async () => {
		context.putLogo.mockImplementation(async (path: string) => {
			const row = await fixture.db.query.experiences.findFirst({
				where: eq(experiences.role, 'Integration role'),
				with: { experienceSkills: true },
			});
			expect(row?.experienceSkills).toHaveLength(1);
			expect(row?.companyLogoBlobUrl).toBeNull();
			expect(await fixture.db.select().from(experienceLogoOperations)).toMatchObject([
				{ state: 'pending', candidateUrl: `${origin}/${path}` },
			]);
			return { url: `${origin}/${path}` };
		});
		await expect(
			experienceActions.createExperience(experienceForm({ companyLogo: source })),
		).rejects.toThrow(dashboard);
		const row = (await getPublicExperiences()).find(({ role }) => role === 'Integration role');
		expect(row?.companyLogoBlobUrl).toMatch(/\/experience-logos\/2-.*\.webp$/);
		expect(row).not.toHaveProperty('companyLogo');
		expect(row).not.toHaveProperty('companyLogoImportedFrom');
		expect(await getExperienceById(2)).toMatchObject({ companyLogoImportedFrom: source });
		const [, uploaded, options] = context.putLogo.mock.calls[0];
		expect(options).toMatchObject({ allowOverwrite: false, contentType: 'image/webp' });
		expect(await sharp(uploaded).metadata()).toMatchObject({
			width: 168,
			height: 84,
			format: 'webp',
			hasAlpha: true,
		});
		expect(context.updateTag).toHaveBeenCalledWith(PUBLIC_EXPERIENCES_CACHE_TAG);
	});

	it('saves an experience when import fails and retries the persisted source', async () => {
		context.downloadLogo.mockRejectedValueOnce(new Error('private upstream details'));
		await expect(
			experienceActions.createExperience(experienceForm({ companyLogo: source })),
		).rejects.toThrow(`${dashboard}?logoWarning=create&experience=2`);
		expect(await getExperienceById(2)).toMatchObject({
			companyLogo: source,
			companyLogoBlobUrl: null,
			companyLogoImportedFrom: null,
		});
		await expect(experienceActions.retryExperienceLogo(2)).rejects.toThrow(dashboard);
		expect(await getExperienceById(2)).toMatchObject({ companyLogoImportedFrom: source });
	});

	it('imports a legacy URL on save, reuses it on later saves and supports refresh', async () => {
		await fixture.db.update(experiences).set({ companyLogo: source });
		expect((await getPublicExperiences())[0].companyLogoBlobUrl).toBeNull();
		expect(context.downloadLogo).not.toHaveBeenCalled();

		const formData = experienceForm({ companyLogo: source });
		await expect(experienceActions.updateExperience(1, formData)).rejects.toThrow(dashboard);
		await expect(experienceActions.updateExperience(1, formData)).rejects.toThrow(dashboard);
		expect(context.putLogo).toHaveBeenCalledTimes(1);

		const oldLogo = (await getExperienceById(1))?.companyLogoBlobUrl;
		formData.set('logoAction', 'refresh');
		await expect(experienceActions.updateExperience(1, formData)).rejects.toThrow(dashboard);
		expect(context.putLogo).toHaveBeenCalledTimes(2);
		expect((await getExperienceById(1))?.companyLogoBlobUrl).not.toBe(oldLogo);
		await reconcileExperienceLogos();
		expect(context.deleteLogo).toHaveBeenCalledExactlyOnceWith(oldLogo, expect.anything());
	});

	it('keeps the previous logo when replacement fails and cleans up after replacement and removal', async () => {
		await expect(
			experienceActions.updateExperience(1, experienceForm({ companyLogo: source })),
		).rejects.toThrow(dashboard);
		const oldLogo = (await getExperienceById(1))?.companyLogoBlobUrl;

		context.downloadLogo.mockRejectedValueOnce(new Error('private upstream details'));
		const changes = experienceForm({ companyLogo: replacement, role: 'Saved alongside logo' });
		await expect(experienceActions.updateExperience(1, changes)).rejects.toThrow(
			`${dashboard}?logoWarning=update-retained&experience=1`,
		);
		expect(await getExperienceById(1)).toMatchObject({
			role: 'Saved alongside logo',
			companyLogo: replacement,
			companyLogoBlobUrl: oldLogo,
			companyLogoImportedFrom: source,
		});
		await reconcileExperienceLogos();
		expect(context.deleteLogo).not.toHaveBeenCalled();

		await expect(experienceActions.updateExperience(1, changes)).rejects.toThrow(dashboard);
		const newLogo = (await getExperienceById(1))?.companyLogoBlobUrl;
		expect(newLogo).not.toBe(oldLogo);
		await expect(
			experienceActions.updateExperience(
				1,
				experienceForm({ companyLogo: replacement, logoAction: 'remove' }),
			),
		).rejects.toThrow(dashboard);
		expect(await getExperienceById(1)).toMatchObject({
			companyLogo: null,
			companyLogoBlobUrl: null,
			companyLogoImportedFrom: null,
		});
		await reconcileExperienceLogos();
		expect(context.deleteLogo).toHaveBeenCalledWith(oldLogo, expect.anything());
		expect(context.deleteLogo).toHaveBeenCalledWith(newLogo, expect.anything());
	});

	it('keeps deletion intent after the experience is removed and retries an unsuccessful cleanup', async () => {
		await expect(
			experienceActions.updateExperience(1, experienceForm({ companyLogo: source })),
		).rejects.toThrow(dashboard);
		const logo = (await getExperienceById(1))?.companyLogoBlobUrl;
		await experienceActions.deleteExperience(1);
		expect(await getExperienceById(1)).toBeUndefined();

		context.deleteLogo.mockRejectedValueOnce(new Error('temporary storage failure'));
		expect(await reconcileExperienceLogos()).toMatchObject({ failed: 1 });
		await fixture.db.update(experienceLogoOperations).set({ leaseUntil: 0 });
		expect(await reconcileExperienceLogos()).toMatchObject({ failed: 0 });
		expect(context.deleteLogo).toHaveBeenLastCalledWith(logo, expect.anything());
	});

	it('fences a delayed upload even if a newer edit reuses its source URL', async () => {
		const started = Promise.withResolvers<string>();
		const release = Promise.withResolvers<void>();
		context.putLogo.mockImplementationOnce(async (path: string) => {
			const url = `${origin}/${path}`;
			started.resolve(url);
			await release.promise;
			return { url };
		});
		const older = experienceActions.updateExperience(
			1,
			experienceForm({ companyLogo: source }),
		);
		const abandoned = await started.promise;
		try {
			await expect(
				experienceActions.updateExperience(1, experienceForm({ companyLogo: source })),
			).rejects.toThrow(dashboard);
		} finally {
			release.resolve();
			await expect(older).rejects.toThrow(dashboard);
		}
		expect((await getExperienceById(1))?.companyLogoBlobUrl).not.toBe(abandoned);
		await reconcileExperienceLogos();
		expect(context.deleteLogo).toHaveBeenCalledExactlyOnceWith(abandoned, expect.anything());
	});

	it('recovers ambiguous uploads and ignores foreign or unowned public references', async () => {
		context.putLogo.mockRejectedValueOnce(new Error('upload response lost'));
		await expect(
			experienceActions.updateExperience(1, experienceForm({ companyLogo: source })),
		).rejects.toThrow(`${dashboard}?logoWarning=update&experience=1`);
		const [pending] = await fixture.db.select().from(experienceLogoOperations);
		expect(pending.state).toBe('pending');
		await reconcileExperienceLogos();
		expect(context.deleteLogo).not.toHaveBeenCalled();

		const foreignImage = pending.candidateUrl?.replace('fixture.public', 'preview.public');
		await fixture.db.update(experiences).set({ companyLogoBlobUrl: foreignImage });
		expect((await getPublicExperiences())[0].companyLogoBlobUrl).toBeNull();

		await fixture.db
			.update(experienceLogoOperations)
			.set({ createdAt: Date.now() - 2 * 24 * 60 * 60 * 1000 });
		await reconcileExperienceLogos();
		expect(context.deleteLogo).toHaveBeenCalledExactlyOnceWith(
			pending.candidateUrl,
			expect.anything(),
		);
	});
});
