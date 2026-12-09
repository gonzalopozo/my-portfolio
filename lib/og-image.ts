import 'server-only';
import * as cheerio from 'cheerio';
import { requireAdmin } from '@/lib/admin';
import { put } from '@/lib/blob';
import { entityIdSchema } from '@/lib/schemas/common';
import { reportOgImageError } from '@/lib/og-image-errors';
import type { OgImageStage, OgImageUploadResult } from '@/lib/og-image-feedback';
import { ImageBudget, OgImageOperationError } from '@/lib/og-image/budget';
import { downloadSource, resolvePublicAddresses } from '@/lib/og-image/network';
import { generateBlurDataUrl, ogImageContentTypes, validateOgImage } from '@/lib/og-image/raster';
import { prepareImageUpload } from '@/lib/og-image/store';

function parseSourceUrl(value: string, base?: URL): URL {
	let url: URL;
	try {
		if (value.length > 2048) throw new Error('Invalid URL');
		url = new URL(value, base);
	} catch {
		throw new OgImageOperationError('invalid-url');
	}
	if (url.protocol !== 'https:' || url.username || url.password) {
		throw new OgImageOperationError('blocked-url');
	}
	return url;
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
		const page = cheerio.load(html.toString('utf8'));
		const meta = page('meta[property="og:image"]').length
			? page('meta[property="og:image"]')
			: page('meta[name="og:image"]');
		const imageUrl = meta.attr('content')?.trim();
		if (!imageUrl) throw new OgImageOperationError('missing-image');
		stage = 'image-url';
		const normalized = parseSourceUrl(imageUrl, webUrl);
		stage = 'image-dns';
		const imageAddresses = await resolvePublicAddresses(normalized, budget);
		stage = 'image-fetch';
		const image = await downloadSource(
			normalized,
			imageAddresses,
			ogImageContentTypes,
			budget,
			() => {
				stage = 'image-body';
			},
		);
		const format = await validateOgImage(image, budget);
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
		try {
			const uploaded = await budget.run(8000, (abortSignal) =>
				put(operation.pathname, image, {
					access: 'public',
					contentType: format.contentType,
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
