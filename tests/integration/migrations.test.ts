import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { temporaryDatabase } from '../fixtures/database';
import { applyMigrations } from '../../scripts/database.mjs';
import { openDatabase } from '../../db/client';
import {
	experiences,
	projects,
	projectSkills,
	skills,
	users,
	accounts,
	sessions,
} from '../../db/schema';
import { eq } from 'drizzle-orm';

let fixture: Awaited<ReturnType<typeof temporaryDatabase>>;
beforeEach(async () => {
	fixture = await temporaryDatabase();
});
afterEach(async () => {
	await fixture.close();
});

describe('committed migrations and constraints', () => {
	it('reapplies safely without deleting data', async () => {
		await applyMigrations(fixture.client);
		expect(await fixture.db.select().from(projects)).toHaveLength(1);
		expect((await fixture.client.execute('PRAGMA foreign_key_check')).rows).toEqual([]);
	});
	it('enforces foreign keys and composite uniqueness', async () => {
		await expect(
			fixture.db.insert(projectSkills).values({ projectId: 999, skillId: 1 }),
		).rejects.toThrow();
		await expect(
			fixture.db.insert(projectSkills).values({ projectId: 1, skillId: 1 }),
		).rejects.toThrow();
	});
	it('cascades project and skill deletion only to their junctions', async () => {
		await fixture.db.delete(projects).where(eq(projects.id, 1));
		expect(await fixture.db.select().from(projectSkills)).toEqual([]);
		expect(await fixture.db.select().from(skills)).toHaveLength(1);
	});
	it('rolls back a multi-statement write after a constraint failure', async () => {
		await expect(
			fixture.db.transaction(async (tx) => {
				await tx
					.update(projects)
					.set({ title: 'Must roll back' })
					.where(eq(projects.id, 1));
				await tx.insert(projectSkills).values({ projectId: 1, skillId: 999 });
			}),
		).rejects.toThrow();
		expect((await fixture.db.select().from(projects))[0].title).toBe(
			'Synthetic portfolio project',
		);
	});
	it('enforces unique users and cascades authentication records', async () => {
		await expect(
			fixture.db
				.insert(users)
				.values({ id: 'duplicate', name: 'Duplicate', email: 'admin@example.test' }),
		).rejects.toThrow();
		await fixture.db.insert(sessions).values({
			id: 'session',
			userId: 'ci-admin',
			token: 'synthetic-token',
			expiresAt: new Date(Date.now() + 60000),
			updatedAt: new Date(),
		});
		await fixture.db.delete(users).where(eq(users.id, 'ci-admin'));
		expect(await fixture.db.select().from(sessions)).toEqual([]);
		expect(
			await fixture.db.select().from(accounts).where(eq(accounts.userId, 'ci-admin')),
		).toEqual([]);
	});
	it('refuses changed or unknown migration ledger entries', async () => {
		await fixture.client.execute("UPDATE __drizzle_migrations SET hash='untrusted' WHERE id=1");
		await expect(applyMigrations(fixture.client)).rejects.toThrow('verified prefix');
	});
});

describe('image recovery migration', () => {
	it('keeps recovery records when projects are deleted', async () => {
		const { projectImageOperations } = await import('../../db/schema');
		await fixture.db.insert(projectImageOperations).values({
			id: 'recovery-record',
			projectId: 1,
			storeOrigin: 'https://fixture.public.blob.vercel-storage.com',
			state: 'pending',
			createdAt: Date.now(),
			updatedAt: Date.now(),
		});
		await fixture.db.delete(projects).where(eq(projects.id, 1));
		expect(await fixture.db.select().from(projectImageOperations)).toHaveLength(1);
	});
});

describe('project preview migration', () => {
	it('expands old rows with nullable text and clears a preview on a legacy URL write', async () => {
		const legacy = openDatabase({ url: `file:${fixture.directory}/legacy.db` });
		const originalUrl = 'https://fixture.public.blob.vercel-storage.com/og-images/1-1.png';
		try {
			await applyMigrations(legacy.client, false, 8);
			await legacy.client.execute({
				sql: 'INSERT INTO projects (id, title, description, og_image_url) VALUES (1, ?, ?, ?)',
				args: ['Legacy project', 'Original data', originalUrl],
			});
			await applyMigrations(legacy.client);
			const [row] = await legacy.db.select().from(projects);
			expect(row).toMatchObject({
				title: 'Legacy project',
				description: 'Original data',
				ogImageUrl: originalUrl,
				ogImageBlurDataUrl: null,
			});
			const preview = 'data:image/webp;base64,fixture';
			await legacy.db.update(projects).set({ ogImageBlurDataUrl: preview });
			const typed = await legacy.client.execute(
				'SELECT typeof(og_image_blur_data_url) AS type FROM projects WHERE id = 1',
			);
			expect(typed.rows[0].type).toBe('text');
			await legacy.client.execute("UPDATE projects SET title = 'Edited' WHERE id = 1");
			expect((await legacy.db.select().from(projects))[0].ogImageBlurDataUrl).toBe(preview);
			await legacy.client.execute({
				sql: 'UPDATE projects SET og_image_url = ? WHERE id = 1',
				args: ['https://fixture.public.blob.vercel-storage.com/og-images/1-2.png'],
			});
			expect((await legacy.db.select().from(projects))[0].ogImageBlurDataUrl).toBeNull();
		} finally {
			legacy.client.close();
		}
	});
});

it('preserves a legacy experience logo source with both hosted fields initially empty', async () => {
	const legacy = openDatabase({ url: `file:${fixture.directory}/legacy-experiences.db` });
	const source = 'https://example.com/logo.png';
	try {
		await applyMigrations(legacy.client, false, 10);
		await legacy.client.execute({
			sql: 'INSERT INTO experiences (role, company, description, company_logo) VALUES (?, ?, ?, ?)',
			args: ['Developer', 'Fixture Company', 'Legacy experience', source],
		});
		await applyMigrations(legacy.client);
		const [row] = await legacy.db.select().from(experiences);
		expect(row).toMatchObject({
			companyLogo: source,
			companyLogoBlobUrl: null,
			companyLogoImportedFrom: null,
		});
	} finally {
		legacy.client.close();
	}
});

it('preserves old experience locations without a Maps URL', async () => {
	const legacy = openDatabase({ url: `file:${fixture.directory}/legacy-location.db` });
	try {
		await applyMigrations(legacy.client, false, 11);
		await legacy.client.execute({
			sql: 'INSERT INTO experiences (role, company, description, location) VALUES (?, ?, ?, ?)',
			args: ['Developer', 'Fixture Company', 'Legacy experience', 'Madrid, España'],
		});
		await applyMigrations(legacy.client);
		expect(await legacy.db.select().from(experiences)).toMatchObject([
			{ location: 'Madrid, España', googleMapsUrl: null },
		]);
	} finally {
		legacy.client.close();
	}
});
