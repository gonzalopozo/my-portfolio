import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { projects } from '../../db/schema/portfolio';
import type { temporaryDatabase } from './database';

export const productionProjectImages = [
	{
		id: 1,
		title: 'Synthetic portfolio project',
		path: '/og-images/1-1.png',
		source: 'public/hobbies/basketball_dark.png',
	},
	{
		id: 2,
		title: 'Synthetic second project',
		path: '/og-images/2-1.png',
		source: 'public/hobbies/cars_dark.png',
	},
	{
		id: 3,
		title: 'Synthetic legacy project image',
		path: '/og-images/3-1.png',
		source: 'public/hobbies/books_dark.png',
	},
] as const;

/** Give production browser tests three representative card images without provider traffic. */
export async function seedProductionProjectImages(
	database: Awaited<ReturnType<typeof temporaryDatabase>>,
) {
	const directory = resolve(database.directory, 'blobs', 'og-images');
	await mkdir(directory, { recursive: true });
	const seeded = await Promise.all(
		productionProjectImages.map(async ({ id, title, source, path }) => {
			const image = await sharp(source).resize(1260, 630).png().toBuffer();
			await writeFile(resolve(directory, path.slice('/og-images/'.length)), image, {
				flag: 'wx',
			});
			const preview = await sharp(image)
				.resize({ width: 10, height: 10, fit: 'inside' })
				.webp({ quality: 40 })
				.toBuffer();
			return {
				id,
				title,
				ogImageUrl: `https://fixture.public.blob.vercel-storage.com${path}`,
				ogImageBlurDataUrl:
					id === 3
						? 'malformed preview'
						: `data:image/webp;base64,${preview.toString('base64')}`,
			};
		}),
	);
	const [first, ...others] = seeded;
	await database.db.transaction(async (tx) => {
		await tx
			.update(projects)
			.set({ ogImageUrl: first.ogImageUrl })
			.where(eq(projects.id, first.id));
		await tx
			.update(projects)
			.set({ ogImageBlurDataUrl: first.ogImageBlurDataUrl })
			.where(eq(projects.id, first.id));
		await tx.insert(projects).values(
			others.map((project) => ({
				...project,
				description: 'Deterministic production browser fixture',
				status: 'active' as const,
				order: project.id,
			})),
		);
	});
}
