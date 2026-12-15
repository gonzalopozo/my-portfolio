import 'server-only';

import { type ImageBudget, OgImageOperationError } from './budget';
import { downloadSource, resolvePublicAddresses } from './network';
import { ogImageContentTypes, validateOgImage } from './raster';

export function parseSourceUrl(value: string, base?: URL): URL {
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

export async function downloadRasterImage(
	value: string,
	budget: ImageBudget,
	options?: {
		base?: URL;
		onStage?: (stage: 'image-url' | 'image-dns' | 'image-fetch' | 'image-body') => void;
	},
) {
	const onStage = options?.onStage;
	onStage?.('image-url');
	const url = parseSourceUrl(value, options?.base);
	onStage?.('image-dns');
	const addresses = await resolvePublicAddresses(url, budget);
	onStage?.('image-fetch');
	const bytes = await downloadSource(url, addresses, ogImageContentTypes, budget, () => {
		onStage?.('image-body');
	});
	return { bytes, format: await validateOgImage(bytes, budget) };
}
