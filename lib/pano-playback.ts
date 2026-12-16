import 'server-only';

import { timingSafeEqual } from 'node:crypto';

const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

function configuredTokens(): string[] {
	return [process.env.PANO_WINDOWS_TOKEN?.trim(), process.env.PANO_ANDROID_TOKEN?.trim()].filter(
		(token): token is string => Boolean(token && TOKEN_PATTERN.test(token)),
	);
}

export function isPanoConfigured(): boolean {
	return configuredTokens().length > 0;
}

export function hasPanoToken(authorization: string | null): boolean {
	const supplied = /^Token ([a-f0-9]{64})$/i.exec(authorization ?? '')?.[1];
	return Boolean(
		supplied &&
		configuredTokens().some((token) =>
			timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(supplied, 'hex')),
		),
	);
}
