import { getTrustedOrigins } from './trusted-origins';

export function getMusicOrigins() {
	const deploymentHosts = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL];
	return [
		...new Set([
			...getTrustedOrigins(process.env.BETTER_AUTH_TRUSTED_ORIGINS),
			...deploymentHosts
				.filter((host): host is string => /^[a-z0-9-]+\.vercel\.app$/.test(host ?? ''))
				.map((host) => `https://${host}`),
		]),
	];
}
