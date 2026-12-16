import { safeWebUrl } from './urls';

export function safeGoogleMapsUrl(value: string | null | undefined): string | undefined {
	const href = safeWebUrl(value);
	if (!href) return undefined;

	const { protocol, hostname, port, pathname } = new URL(href);
	if (protocol !== 'https:' || port) return undefined;

	if (hostname === 'maps.app.goo.gl' || hostname === 'maps.google.com') return href;
	if (
		['www.google.com', 'google.com', 'goo.gl'].includes(hostname) &&
		(pathname === '/maps' || pathname.startsWith('/maps/'))
	) {
		return href;
	}
	return undefined;
}
