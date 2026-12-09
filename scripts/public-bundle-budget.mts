import { realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { load } from 'cheerio';
import sizeLimit from 'size-limit';
import filePlugin from '@size-limit/file';
import { z } from '../lib/zod';

const STATIC_PREFIX = '/_next/static/';
const CODE_LIMIT_BYTES = 320_000;

/** Use the route's actual entry files so unrelated and deferred chunks stay out. */
export function publicEntryFiles(html: string, links: string | null, origin: string) {
	const root = new URL(origin);
	const $ = load(html);
	const files = new Set<string>();

	function add(reference: string | undefined, extension: RegExp) {
		if (!reference) return;
		const url = new URL(reference, root);
		if (url.origin !== root.origin || !url.pathname.startsWith(STATIC_PREFIX)) return;
		const path = decodeURIComponent(url.pathname.slice(STATIC_PREFIX.length));
		if (!extension.test(path)) return;
		if (
			path.includes('\\') ||
			path.split('/').some((part) => !part || part === '.' || part === '..')
		) {
			throw new Error('Public bundle contains an invalid build asset path.');
		}
		files.add(path);
	}

	const script = /\.(?:js|mjs)$/;
	const style = /\.css$/;
	$('script[src]:not([nomodule])').each((_index, tag) => add($(tag).attr('src'), script));
	$('link[href]').each((_index, tag) => {
		const link = $(tag);
		const rel = link.attr('rel');
		const as = link.attr('as');
		if (rel === 'stylesheet' || (rel === 'preload' && as === 'style'))
			add(link.attr('href'), style);
		if (rel === 'modulepreload' || (rel === 'preload' && as === 'script'))
			add(link.attr('href'), script);
	});

	for (const match of (links ?? '').matchAll(/<([^>]+)>([^<]*)/g)) {
		const [, reference, attributes] = match;
		if (/;\s*rel="?stylesheet\b/i.test(attributes)) add(reference, style);
		if (/;\s*rel="?modulepreload\b/i.test(attributes)) add(reference, script);
		if (/;\s*rel="?preload\b/i.test(attributes)) {
			if (/;\s*as="?script\b/i.test(attributes)) add(reference, script);
			if (/;\s*as="?style\b/i.test(attributes)) add(reference, style);
		}
	}

	const entries = [...files].sort();
	if (!entries.some((path) => script.test(path)) || !entries.some((path) => style.test(path))) {
		throw new Error('The public HTML must reference both JavaScript and CSS build assets.');
	}
	return entries;
}

export async function enforcePublicBundleBudget(
	home: Response,
	html: string,
	buildDirectory: string,
) {
	const entries = publicEntryFiles(html, home.headers.get('link'), home.url);
	const root = await realpath(resolve(buildDirectory, 'static'));
	const files = await Promise.all(
		entries.map(async (entry) => {
			const path = await realpath(resolve(root, entry));
			if (!path.startsWith(root + sep) || !(await stat(path)).isFile())
				throw new Error('Public bundle references an asset outside the build.');
			return path;
		}),
	);
	const [{ size }] = z
		.tuple([z.object({ size: z.int().positive() })])
		.parse(await sizeLimit([filePlugin], { checks: [{ files, gzip: true }] }));
	console.info(
		JSON.stringify({
			event: 'public-bundle-size',
			files: files.length,
			gzipBytes: size,
			limitBytes: CODE_LIMIT_BYTES,
		}),
	);
	if (size > CODE_LIMIT_BYTES) {
		throw new Error('The public homepage JavaScript and CSS exceed 320,000 gzip bytes.');
	}
}
