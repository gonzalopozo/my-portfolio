import 'server-only';
import { get as sdkGet, put as sdkPut, del as sdkDelete } from '@vercel/blob';
import { getBlobReadWriteToken } from './blob-environment';

/** Offline fixtures are available only in an explicitly isolated, non-hosted test process. */
function isolated() {
	return (
		process.env.PORTFOLIO_TEST_BUILD === 'true' &&
		process.env.APP_ENV === 'test' &&
		!process.env.VERCEL &&
		Boolean(process.env.TEST_FIXTURE_DIRECTORY)
	);
}

export const put: typeof sdkPut = async (pathname, body, options) => {
	if (isolated()) {
		const { putFixture } = await import('../tests/fixtures/blob');
		return putFixture(pathname, body, options);
	}
	return sdkPut(pathname, body, { ...options, token: getBlobReadWriteToken() });
};

export const del: typeof sdkDelete = async (url, options) => {
	if (isolated()) {
		const { deleteFixture } = await import('../tests/fixtures/blob');
		await deleteFixture(url);
		return;
	}
	return sdkDelete(url, { ...options, token: getBlobReadWriteToken() });
};

/** Read an already verified public object using the configured store's credential. */
export async function getPublicBlob(url: URL, abortSignal: AbortSignal) {
	if (isolated()) {
		const { readFixture } = await import('../tests/fixtures/blob');
		const response = await readFixture(url);
		if (!response.ok || !response.body) return null;
		return { stream: response.body, size: Number(response.headers.get('content-length')) };
	}

	const result = await sdkGet(url.pathname.slice(1), {
		access: 'public',
		token: getBlobReadWriteToken(),
		abortSignal,
	});
	if (!result) return null;
	if (result.statusCode !== 200 || result.blob.url !== url.href) {
		await result.stream?.cancel();
		throw new Error('Public Blob response differs from the verified object.');
	}
	return { stream: result.stream, size: result.blob.size };
}
