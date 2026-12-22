import { describe, expect, it } from 'vitest';
import { publicEntryFiles } from '../../scripts/public-bundle-budget.mjs';

const origin = 'http://127.0.0.1:3001';

describe('public JavaScript and CSS budget inputs', () => {
	it('includes public entry points and preload headers once and limits measurement to build files', () => {
		const html = [
			'<script src="/_next/static/immutable/chunks/app.js"></script>',
			'<script src="/_next/static/immutable/chunks/legacy.js" nomodule></script>',
			'<link rel="preload" as="script" href="/_next/static/immutable/chunks/app.js?draft=1">',
			'<link rel="preload" as="script" href="/_next/static/immutable/chunks/preloaded.js">',
			'<link rel="preload" as="style" href="/_next/static/immutable/chunks/preloaded.css">',
			'<link rel="modulepreload" href="/_next/static/immutable/chunks/module.mjs">',
			'<link rel="stylesheet" href="/_next/static/immutable/chunks/public.css">',
			'<link rel="preload" as="font" href="/_next/static/media/face.woff2">',
			'<link rel="prefetch" href="/_next/static/immutable/chunks/admin.js">',
			'<script src="https://elsewhere.test/_next/static/external.js"></script>',
		].join('');
		const headers =
			'</_next/static/immutable/chunks/shared.js>; rel="modulepreload", ' +
			'</_next/static/immutable/chunks/other.css>; rel=preload; as=style';
		expect(publicEntryFiles(html, headers, origin)).toEqual([
			'immutable/chunks/app.js',
			'immutable/chunks/module.mjs',
			'immutable/chunks/other.css',
			'immutable/chunks/preloaded.css',
			'immutable/chunks/preloaded.js',
			'immutable/chunks/public.css',
			'immutable/chunks/shared.js',
		]);
	});

	it('rejects empty or incomplete input rather than passing a zero-byte budget', () => {
		expect(() =>
			publicEntryFiles('<script src="/_next/static/app.js"></script>', null, origin),
		).toThrow('JavaScript and CSS');
	});

	it('rejects path separators escaped into a static asset URL', () => {
		expect(() =>
			publicEntryFiles('<script src="/_next/static/..%2f./other.js"></script>', null, origin),
		).toThrow('invalid build asset path');
	});
});
