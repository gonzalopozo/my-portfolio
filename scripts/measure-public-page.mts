import { chromium } from '@playwright/test';
import {
	measurePublicPage,
	publicDesktop,
	PUBLIC_FIRST_SCREEN_LIMIT_BYTES,
} from './public-page-transfer.mjs';

if (process.env.CIRCLECI || process.env.GITHUB_ACTIONS || process.env.VERCEL)
	throw new Error('Homepage transfer measurements run locally.');

const homepage = 'https://www.gonzalopozo.dev/';
const browser = await chromium.launch();
try {
	const beforeMap = await browser.newContext(publicDesktop);
	const initial = await measurePublicPage(await beforeMap.newPage(), homepage, false);
	console.info(JSON.stringify({ event: 'public-first-screen', ...initial }));
	await beforeMap.close();

	const autoMap = await browser.newContext(publicDesktop);
	const complete = await measurePublicPage(await autoMap.newPage(), homepage, true);
	console.info(JSON.stringify({ event: 'public-with-automatic-map', ...complete }));
	if (initial.bytes >= PUBLIC_FIRST_SCREEN_LIMIT_BYTES) {
		console.error('The first screen exceeds the public transfer budget.');
		process.exitCode = 1;
	}
} finally {
	await browser.close();
}
