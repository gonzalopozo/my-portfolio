import 'server-only';

import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import chromium from '@sparticuz/chromium-min';
import puppeteer, { type GoToOptions, type WaitForSelectorOptions } from 'puppeteer-core';
import { extract } from 'tar';

const version = '158.0.1';
const digests = {
	x64: '7974ca7a4afb807d6f83dbceb7f1635cd5d06bdff656c26a13f2c71c98a55801',
	arm64: '30000a9cf258b2d933cb2a319325d8625281be2bbf97b239445e5119310a5956',
};
const packFiles = new Set(['chromium.br', 'fonts.tar.br', 'swiftshader.tar.br', 'al2023.tar.br']);
const spotifyOrigin = 'https://open.spotify.com';
const spotifyHosts = new Set([
	'open.spotify.com',
	'api-partner.spotify.com',
	'clienttoken.spotify.com',
]);
let executable: Promise<string> | undefined;

async function extractChromium(architecture: keyof typeof digests): Promise<string> {
	const directory = await mkdtemp(join(tmpdir(), 'portfolio-chromium-'));
	try {
		const pack = join(directory, 'chromium.tar');
		const url = `https://github.com/Sparticuz/chromium/releases/download/v${version}/chromium-v${version}-pack.${architecture}.tar`;
		const response = await fetch(url, {
			signal: AbortSignal.timeout(22_000),
			cache: 'no-store',
		});
		if (!response.ok || !response.body) throw new Error('Chromium pack unavailable.');

		const digest = createHash('sha256');
		const reader = response.body.getReader();
		await pipeline(
			async function* () {
				let bytes = 0;
				try {
					for (;;) {
						const { done, value } = await reader.read();
						if (done) return;
						bytes += value.byteLength;
						if (bytes > 128 * 1024 * 1024) {
							throw new Error('Chromium pack exceeds its download limit.');
						}
						digest.update(value);
						yield value;
					}
				} finally {
					await reader.cancel().catch(() => undefined);
					reader.releaseLock();
				}
			},
			createWriteStream(pack, { flags: 'wx' }),
		);
		if (digest.digest('hex') !== digests[architecture]) {
			throw new Error('Chromium pack integrity check failed.');
		}

		await extract({
			file: pack,
			cwd: directory,
			strict: true,
			filter: (path, entry) =>
				entry.type === 'File' && packFiles.has(path.replace(/^\.\//, '')),
		});
		return await chromium.executablePath(directory);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}

function isSpotifyResource(value: string) {
	const url = new URL(value);
	return (
		url.protocol === 'https:' &&
		!url.port &&
		(spotifyHosts.has(url.hostname) ||
			url.hostname.endsWith('.spotifycdn.com') ||
			url.hostname.endsWith('.scdn.co'))
	);
}

export async function createSpotifyBrowserLauncher() {
	const architecture = process.arch;
	if (architecture !== 'x64' && architecture !== 'arm64') return null;
	executable ??= extractChromium(architecture).catch((error: unknown) => {
		executable = undefined;
		throw error;
	});
	const executablePath = await executable;

	return {
		async launch(options?: { timeout?: number }) {
			const browser = await puppeteer.launch({
				executablePath,
				headless: 'shell',
				pipe: true,
				timeout: options?.timeout,
				args: [
					'--no-sandbox',
					'--disable-setuid-sandbox',
					// Use Sparticuz's serverless renderer startup mode.
					'--no-zygote',
					'--disable-dev-shm-usage',
					'--disable-gpu',
				],
				env: {
					PATH: process.env.PATH,
					HOME: tmpdir(),
					TMPDIR: tmpdir(),
					LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
					FONTCONFIG_PATH: process.env.FONTCONFIG_PATH,
					LANG: 'en_US.UTF-8',
				},
			});
			return {
				async newPage() {
					const page = await browser.newPage();
					return {
						bypassServiceWorker: () => page.setBypassServiceWorker(true),
						async restrictRequests() {
							await page.setRequestInterception(true);
							page.on('request', (request) => {
								const allowed = request.isNavigationRequest()
									? new URL(request.url()).origin === spotifyOrigin
									: isSpotifyResource(request.url()) &&
										request.resourceType() !== 'media';
								void (allowed ? request.continue() : request.abort()).catch(
									() => undefined,
								);
							});
						},
						goto: (url: string, navigation?: GoToOptions) => page.goto(url, navigation),
						waitForSelector: (selector: string, wait?: WaitForSelectorOptions) =>
							page.waitForSelector(selector, wait),
						async evaluate<T>(callback: () => T): Promise<T> {
							return await page.evaluate(callback);
						},
					};
				},
				close: async () => {
					const child = browser.process();
					const deadline = setTimeout(() => child?.kill('SIGKILL'), 1500);
					try {
						await browser.close();
					} finally {
						clearTimeout(deadline);
						if (child && child.exitCode === null && child.signalCode === null) {
							child.kill('SIGKILL');
						}
					}
				},
			};
		},
	};
}
