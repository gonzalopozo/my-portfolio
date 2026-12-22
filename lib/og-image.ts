import 'server-only';
import { requireAdmin } from '@/lib/admin';
import { htmlElements } from '@/lib/html-elements';
import { entityIdSchema } from '@/lib/schemas/common';
import { reportOgImageError } from '@/lib/og-image-errors';
import type { OgImageStage, OgImageUploadResult } from '@/lib/og-image-feedback';
import { ImageBudget, OgImageOperationError } from '@/lib/og-image/budget';
import { downloadSource, resolvePublicAddresses } from '@/lib/og-image/network';
import { generateBlurDataUrl } from '@/lib/og-image/raster';
import { downloadRasterImage, parseSourceUrl } from '@/lib/og-image/direct-image';
import { uploadImmutableImage } from '@/lib/og-image/blob-image';
import { prepareImageUpload } from '@/lib/og-image/store';

function findOgImage(html: string): string | undefined {
	let namedImage: string | null = null;
	for (const { tagName, attrs } of htmlElements(html)) {
		if (tagName !== 'meta') continue;
		const content = attrs.find(({ name }) => name === 'content')?.value.trim();
		if (attrs.some(({ name, value }) => name === 'property' && value === 'og:image')) {
			return content;
		}
		if (
			namedImage === null &&
			attrs.some(({ name, value }) => name === 'name' && value === 'og:image')
		) {
			namedImage = content ?? '';
		}
	}
	return namedImage ?? undefined;
}

/** Upload intent is durable before Blob is contacted, including ambiguous upload failures. */
export async function saveImageInVercelBlob(
	url: string,
	projectId: number,
	previousImage: string | null = null,
	budget = new ImageBudget(),
): Promise<OgImageUploadResult> {
	await requireAdmin();
	let stage: OgImageStage = 'page-url';
	let operationId: string | undefined;
	try {
		if (!entityIdSchema.safeParse(projectId).success) {
			throw new OgImageOperationError('invalid-project');
		}
		const webUrl = parseSourceUrl(url);
		stage = 'page-dns';
		const pageAddresses = await resolvePublicAddresses(webUrl, budget);
		stage = 'page-fetch';
		const html = await downloadSource(webUrl, pageAddresses, ['text/html'], budget, () => {
			stage = 'page-body';
		});
		stage = 'metadata';
		const imageUrl = findOgImage(html.toString('utf8'));
		if (!imageUrl) throw new OgImageOperationError('missing-image');
		const { bytes: image, format } = await downloadRasterImage(imageUrl, budget, {
			base: webUrl,
			onStage: (nextStage) => {
				stage = nextStage;
			},
		});
		stage = 'placeholder';
		const blurDataUrl = await generateBlurDataUrl(image, budget);
		stage = 'persistence';
		const operation = await prepareImageUpload(
			projectId,
			format.extension,
			previousImage,
			budget,
		);
		operationId = operation.id;
		stage = 'upload';
		await uploadImmutableImage(operation, image, format.contentType, budget);
		return { ok: true, url: operation.candidateUrl, operationId: operation.id, blurDataUrl };
	} catch (error) {
		return {
			ok: false,
			error: reportOgImageError(
				error instanceof OgImageOperationError ? error.code : 'unexpected',
				stage,
				projectId,
				error instanceof OgImageOperationError ? error.httpStatus : undefined,
				operationId,
			),
		};
	}
}
