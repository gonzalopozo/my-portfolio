import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, asc, eq, lt, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { experienceLogoOperations as operations } from '@/db/schema/experience-logo-operations';
import { experiences } from '@/db/schema/portfolio';
import { getBlobPublicHostname } from '@/lib/blob-environment';
import type { ExperienceLogoOutcome } from '@/lib/experience-logo-feedback';
import { logOperation } from '@/lib/observability/logger';
import { isExperienceLogoUrl } from '@/lib/security/blob-ownership';
import {
	abandonedImageUploadAge,
	deleteUnreferencedImage,
	uploadImmutableImage,
} from '@/lib/og-image/blob-image';
import { ImageBudget, OgImageOperationError } from '@/lib/og-image/budget';
import { downloadRasterImage } from '@/lib/og-image/direct-image';
import { optimizeCompanyLogo } from '@/lib/og-image/raster';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const experienceLogoColumns = {
	id: experiences.id,
	companyLogo: experiences.companyLogo,
	companyLogoBlobUrl: experiences.companyLogoBlobUrl,
	companyLogoImportedFrom: experiences.companyLogoImportedFrom,
	updatedAt: experiences.updatedAt,
};

type LogoSnapshot = Pick<typeof experiences.$inferSelect, keyof typeof experienceLogoColumns>;

// A monotonically increasing timestamp fences even same-millisecond edits and A→B→A changes.
export function nextExperienceRevision() {
	return sql`max(${experiences.updatedAt} + 1, ${Date.now()})`;
}

function ownedExperienceLogo(id: number, url: string | null) {
	return url && isExperienceLogoUrl(url, id, getBlobPublicHostname()) ? url : null;
}

export async function recordExperienceLogoCleanup(
	tx: Transaction,
	experienceId: number,
	url: string | null,
) {
	const previousImage = ownedExperienceLogo(experienceId, url);
	if (!previousImage) return;
	await tx.insert(operations).values({
		id: randomUUID(),
		experienceId,
		storeOrigin: new URL(previousImage).origin,
		previousImage,
		state: 'applied',
		createdAt: Date.now(),
	});
}

async function applyLogo(
	snapshot: LogoSnapshot,
	operationId: string,
	candidateUrl: string,
	source: string,
	budget: ImageBudget,
) {
	return await budget.run(3000, () =>
		db.transaction(async (tx) => {
			// Claim the pending intent and change the reference in one transaction.
			const [operation] = await tx
				.update(operations)
				.set({ state: 'applied' })
				.where(
					and(
						eq(operations.id, operationId),
						eq(operations.experienceId, snapshot.id),
						eq(operations.candidateUrl, candidateUrl),
						eq(operations.state, 'pending'),
					),
				)
				.returning({ id: operations.id });
			if (!operation) return false;

			const [saved] = await tx
				.update(experiences)
				.set({
					companyLogoBlobUrl: candidateUrl,
					companyLogoImportedFrom: source,
					updatedAt: experiences.updatedAt,
				})
				.where(
					and(
						eq(experiences.id, snapshot.id),
						eq(experiences.companyLogo, source),
						eq(experiences.updatedAt, snapshot.updatedAt),
						sql`${experiences.companyLogoBlobUrl} is ${snapshot.companyLogoBlobUrl}`,
					),
				)
				.returning({ id: experiences.id });
			if (saved) return true;

			await tx
				.update(operations)
				.set({ state: 'abandoned' })
				.where(eq(operations.id, operationId));
			return false;
		}),
	);
}

export async function importExperienceLogo(
	snapshot: LogoSnapshot,
	refresh = false,
): Promise<ExperienceLogoOutcome> {
	const source = snapshot.companyLogo;
	const previousImage = ownedExperienceLogo(snapshot.id, snapshot.companyLogoBlobUrl);
	if (!source || (!refresh && previousImage && snapshot.companyLogoImportedFrom === source)) {
		return 'unchanged';
	}

	const budget = new ImageBudget();
	const operationId = randomUUID();
	try {
		const { bytes } = await downloadRasterImage(source, budget);
		const logo = await optimizeCompanyLogo(bytes, budget);
		const pathname = `experience-logos/${snapshot.id}-${Date.now()}-${operationId}.webp`;
		const origin = new URL(getBlobPublicHostname() ?? '').origin;
		const candidateUrl = `${origin}/${pathname}`;
		if (!ownedExperienceLogo(snapshot.id, candidateUrl)) {
			throw new OgImageOperationError('upload-failed');
		}
		await budget.run(3000, () =>
			db.insert(operations).values({
				id: operationId,
				experienceId: snapshot.id,
				storeOrigin: origin,
				candidateUrl,
				previousImage,
				state: 'pending',
				createdAt: Date.now(),
			}),
		);
		await uploadImmutableImage({ pathname, candidateUrl }, logo, 'image/webp', budget);
		const applied = await applyLogo(snapshot, operationId, candidateUrl, source, budget).catch(
			async (error: unknown) => {
				// The transaction may have committed even if its response was lost.
				const [current] = await budget.run(2000, () =>
					db
						.select({ url: experiences.companyLogoBlobUrl })
						.from(experiences)
						.where(eq(experiences.id, snapshot.id)),
				);
				if (current?.url === candidateUrl) return true;
				throw error;
			},
		);
		return applied ? 'imported' : 'superseded';
	} catch (error) {
		// An upload or database timeout can lose its response after succeeding.
		// The durable intent lets reconciliation resolve the result safely.
		logOperation('warn', {
			operation: 'experience_logo.import',
			classification: error instanceof OgImageOperationError ? error.code : 'unexpected',
			reference: operationId,
		});
		return previousImage ? 'failed-with-logo' : 'failed';
	}
}

export async function reconcileExperienceLogos() {
	const budget = new ImageBudget(45_000);
	const origin = new URL(getBlobPublicHostname() ?? '').origin;
	const now = Date.now();
	const due = await budget.run(3000, () =>
		db
			.select({ id: operations.id })
			.from(operations)
			.where(
				and(
					eq(operations.storeOrigin, origin),
					lt(operations.leaseUntil, now),
					or(
						eq(operations.state, 'applied'),
						eq(operations.state, 'abandoned'),
						and(
							eq(operations.state, 'pending'),
							lt(operations.createdAt, now - abandonedImageUploadAge),
						),
					),
				),
			)
			.orderBy(asc(operations.createdAt))
			.limit(100),
	);
	let processed = 0;
	let failed = 0;
	/* eslint-disable react-doctor/async-await-in-loop -- Keep cleanup sequential within the worker budget. */
	for (const { id } of due) {
		try {
			budget.remaining(1);
		} catch {
			break;
		}
		const leaseUntil = Date.now() + 60_000;
		try {
			const [operation] = await budget.run(3000, () =>
				db
					.update(operations)
					.set({
						leaseUntil,
						state: sql`case when ${operations.state} = 'pending' then 'abandoned' else ${operations.state} end`,
					})
					.where(
						and(
							eq(operations.id, id),
							ne(operations.state, 'complete'),
							lt(operations.leaseUntil, Date.now()),
						),
					)
					.returning(),
			);
			if (!operation) continue;
			const url =
				operation.state === 'applied' ? operation.previousImage : operation.candidateUrl;
			if (url) {
				await deleteUnreferencedImage(
					url,
					Boolean(ownedExperienceLogo(operation.experienceId, url)),
					async () => {
						const [referenced] = await db
							.select({ id: experiences.id })
							.from(experiences)
							.where(eq(experiences.companyLogoBlobUrl, url))
							.limit(1);
						return Boolean(referenced);
					},
					budget,
				);
			}
			await budget.run(3000, () =>
				db
					.update(operations)
					.set({ state: 'complete', leaseUntil: 0 })
					.where(and(eq(operations.id, id), eq(operations.leaseUntil, leaseUntil))),
			);
			processed++;
		} catch {
			// A failed deletion remains eligible once the lease expires.
			failed++;
			logOperation('warn', {
				operation: 'experience_logo.reconciliation',
				classification: 'retry-pending',
				reference: id,
			});
		}
	}
	/* eslint-enable react-doctor/async-await-in-loop */
	return { processed, failed };
}
