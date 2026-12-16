const projectImagePath =
	/^\/og-images\/([0-9]+)-[0-9]+(?:-[A-Za-z0-9]+)?\.(?:png|jpg|jpeg|webp|gif|avif)$/;

const experienceLogoPath =
	/^\/experience-logos\/([0-9]+)-[0-9]+-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp$/;

function isOwnedBlobUrl(
	value: string,
	ownerId: number | undefined,
	origin: string | undefined,
	pathPattern: RegExp,
) {
	if (!ownerId || !Number.isSafeInteger(ownerId) || ownerId < 1 || !origin) return false;
	try {
		const configured = new URL(origin);
		const url = new URL(value);
		const imagePath = pathPattern.exec(url.pathname);
		return (
			configured.protocol === 'https:' &&
			configured.hostname.endsWith('.public.blob.vercel-storage.com') &&
			configured.pathname === '/' &&
			!configured.username &&
			!configured.password &&
			!configured.search &&
			!configured.hash &&
			url.origin === configured.origin &&
			!url.username &&
			!url.password &&
			!url.search &&
			!url.hash &&
			imagePath?.[1] === String(ownerId)
		);
	} catch {
		return false;
	}
}

export function isProjectImageUrl(
	value: string,
	projectId: number | undefined,
	origin: string | undefined,
) {
	return isOwnedBlobUrl(value, projectId, origin, projectImagePath);
}

export function isExperienceLogoUrl(
	value: string,
	experienceId: number,
	origin: string | undefined,
) {
	if (!isOwnedBlobUrl(value, experienceId, origin, experienceLogoPath)) return false;
	const url = new URL(value);
	return value === `${url.origin}${url.pathname}`;
}
