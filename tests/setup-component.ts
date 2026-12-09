import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vite returns asset URLs. Next.js supplies dimensions and a preview for these imports.
const fixtures = vi.hoisted(() => ({
	// cspell:disable-next-line
	blurDataURL: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
}));
vi.mock('@/public/cv_pic.png', () => ({
	default: { src: '/cv_pic.png', width: 400, height: 533, ...fixtures },
}));
vi.mock('@/public/arroyomolinos.jpg', () => ({
	default: { src: '/arroyomolinos.jpg', width: 640, height: 480, ...fixtures },
}));

afterEach(cleanup);
