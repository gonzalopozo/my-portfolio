import 'server-only';

import { del, put } from '@/lib/blob';
import { type ImageBudget, OgImageOperationError } from './budget';

export const abandonedImageUploadAge = 24 * 60 * 60 * 1000;

export async function uploadImmutableImage(
	operation: { pathname: string; candidateUrl: string },
	image: Buffer,
	contentType: string,
	budget: ImageBudget,
) {
	try {
		const uploaded = await budget.run(8000, (abortSignal) =>
			put(operation.pathname, image, {
				access: 'public',
				contentType,
				cacheControlMaxAge: 31536000,
				addRandomSuffix: false,
				allowOverwrite: false,
				abortSignal,
			}),
		);
		if (uploaded.url !== operation.candidateUrl)
			throw new OgImageOperationError('upload-failed');
	} catch (error) {
		if (error instanceof OgImageOperationError) throw error;
		throw new OgImageOperationError('upload-failed');
	}
}

export async function deleteUnreferencedImage(
	url: string,
	isOwned: boolean,
	isReferenced: () => Promise<boolean>,
	budget: ImageBudget,
) {
	if (!isOwned) throw new OgImageOperationError('delete-failed');
	if (!(await budget.run(3000, isReferenced))) {
		await budget.run(2000, (abortSignal) => del(url, { abortSignal }));
	}
}
