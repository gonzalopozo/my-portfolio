'use client';

import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

function filterPortfolioEvent<Event extends { url: string }>(event: Event): Event | null {
	let url: URL;
	try {
		url = new URL(event.url);
	} catch {
		return null;
	}

	// Staged candidates also use the production environment. The bare domain redirects to www.
	if (url.origin !== 'https://www.gonzalopozo.dev') return null;

	return { ...event, url: `${url.origin}${url.pathname}` };
}

export function PortfolioAnalytics() {
	return (
		<>
			<Analytics beforeSend={filterPortfolioEvent} />
			<SpeedInsights beforeSend={filterPortfolioEvent} softNavs={false} />
		</>
	);
}
