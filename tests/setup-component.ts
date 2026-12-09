import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vite returns asset URLs. Next.js supplies dimensions and a preview for these imports.
const fixtures = vi.hoisted(() => ({
	// cspell:disable-next-line
	blurDataURL: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
}));
vi.mock('@/public/emoji_me.png', () => ({
	default: { src: '/emoji_me.png', width: 887, height: 887, ...fixtures },
}));
vi.mock('@/public/emoji_me_hover.png', () => ({
	default: { src: '/emoji_me_hover.png', width: 887, height: 887 },
}));
vi.mock('@/public/arroyomolinos.jpg', () => ({
	default: { src: '/arroyomolinos.jpg', width: 640, height: 480, ...fixtures },
}));

afterEach(cleanup);
