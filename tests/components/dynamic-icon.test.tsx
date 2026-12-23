import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DynamicIcon } from '@/components/public/dynamic-icon';
import { resolveSkillIconColors } from '@/lib/skill-icon-color';
import { loadSkillIcon } from '@/lib/skill-icons/storage';
import { normalizeSkillIconSvg } from '@/lib/skill-icons/svg';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@/lib/skill-icons/storage', () => ({ loadSkillIcon: vi.fn() }));

it.each([
	{ source: 'library icon', paintSelector: 'svg', customIconUrl: null },
	{
		source: 'uploaded SVG',
		paintSelector: 'path',
		customIconUrl: 'https://example.test/skill-icons/test.svg',
	},
])('renders both theme colors on a $source', async ({ paintSelector, customIconUrl }) => {
	if (customIconUrl) {
		vi.mocked(loadSkillIcon).mockResolvedValueOnce(
			normalizeSkillIconSvg(
				'<svg viewBox="0 0 24 24"><path fill="red" d="M1 1h20v20H1z"/></svg>',
			),
		);
	}

	const { container } = render(
		await DynamicIcon({
			iconFullName: customIconUrl ? null : 'SiReact|si',
			customIconUrl,
			colors: resolveSkillIconColors('#61dafb'),
		}),
	);
	const svg = container.querySelector('svg');
	expect(svg).toHaveAttribute('aria-hidden', 'true');
	expect(svg?.style.getPropertyValue('--icon-color-light')).toBe('#000000');
	expect(svg?.style.getPropertyValue('--icon-color-dark')).toBe('#61dafb');
	expect(container.querySelector(paintSelector)).toHaveAttribute('fill', 'currentColor');
});
