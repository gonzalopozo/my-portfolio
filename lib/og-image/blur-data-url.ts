import 'server-only';

export const BLUR_DATA_URL_PREFIX = 'data:image/webp;base64,';
const MAX_DATA_URL_LENGTH = 1024;

/** Reject malformed stored previews without running an image decoder during rendering. */
export function decodeBlurDataUrl(value: string | null): Buffer | null {
	if (
		typeof value !== 'string' ||
		value.length > MAX_DATA_URL_LENGTH ||
		!value.startsWith(BLUR_DATA_URL_PREFIX)
	)
		return null;

	const encoded = value.slice(BLUR_DATA_URL_PREFIX.length);
	const bytes = Buffer.from(encoded, 'base64');
	if (
		bytes.length < 20 ||
		bytes.toString('base64') !== encoded ||
		bytes.toString('latin1', 0, 4) !== 'RIFF' ||
		bytes.readUInt32LE(4) !== bytes.length - 8 ||
		bytes.toString('latin1', 8, 12) !== 'WEBP'
	) {
		return null;
	}

	let offset = 12;
	let hasFrame = false;
	while (offset + 8 <= bytes.length) {
		const kind = bytes.toString('latin1', offset, offset + 4);
		const size = bytes.readUInt32LE(offset + 4);
		offset += 8 + size + (size % 2);
		if (size === 0 || offset > bytes.length) return null;
		if (kind === 'VP8 ' || kind === 'VP8L') hasFrame = true;
	}
	return hasFrame && offset === bytes.length ? bytes : null;
}
