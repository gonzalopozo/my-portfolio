import { describe, expect, it } from 'vitest';
import {
	getContrastRatio,
	getRelativeLuminance,
	hasSkillIconContrast,
	resolveSkillIconColors,
	SKILL_ICON_CARD_LUMINANCE,
} from '@/lib/skill-icon-color';

describe('WCAG skill icon contrast', () => {
	it('converts sRGB on both sides of the transfer function and weights each channel', () => {
		expect(getRelativeLuminance(0, 0, 0)).toBe(0);
		expect(getRelativeLuminance(255, 255, 255)).toBeCloseTo(1);
		expect(getRelativeLuminance(255, 0, 0)).toBe(0.2126);
		expect(getRelativeLuminance(0, 255, 0)).toBe(0.7152);
		expect(getRelativeLuminance(0, 0, 255)).toBe(0.0722);
		expect(getRelativeLuminance(10, 10, 10)).toBeCloseTo(0.00303526983549, 12);
		expect(getRelativeLuminance(11, 11, 11)).toBeCloseTo(0.0033465357639, 12);
	});

	it('computes contrast regardless of which color is lighter', () => {
		expect(getContrastRatio(0, 1)).toBe(21);
		expect(getContrastRatio(1, 0)).toBe(21);
		expect(getContrastRatio(0.5, 0.5)).toBe(1);
	});

	it('accepts 3:1 exactly and compares nearby ratios without rounding', () => {
		expect(getContrastRatio(0.7, 0.2)).toBe(3);
		expect(hasSkillIconContrast(0.699999, 0.2)).toBe(false);
		expect(hasSkillIconContrast(0.7, 0.2)).toBe(true);
		expect(hasSkillIconContrast(0.700001, 0.2)).toBe(true);
	});

	it.each([
		['#000000', '#000000', '#ffffff'],
		['#333333', '#333333', '#ffffff'],
		['#000080', '#000080', '#ffffff'],
		['#ffffff', '#000000', '#ffffff'],
		['#fffdd0', '#000000', '#fffdd0'],
		['#ffff99', '#000000', '#ffff99'],
		['#61DAFB', '#000000', '#61DAFB'],
		['#ff0000', '#ff0000', '#ff0000'],
		['#949494', '#949494', '#949494'],
		['#959595', '#000000', '#959595'],
	])('resolves %s to colors with at least 3:1 card contrast', (saved, light, dark) => {
		const colors = resolveSkillIconColors(saved);
		expect(colors).toEqual({ light, dark });
		for (const theme of ['light', 'dark'] as const) {
			const color = colors[theme];
			const luminance = getRelativeLuminance(
				Number.parseInt(color.slice(1, 3), 16),
				Number.parseInt(color.slice(3, 5), 16),
				Number.parseInt(color.slice(5, 7), 16),
			);
			const contrast = getContrastRatio(luminance, SKILL_ICON_CARD_LUMINANCE[theme]);
			expect(contrast).toBeGreaterThanOrEqual(3);
		}
	});

	it.each([null, undefined, '', '#abc', '#ff000080', 'red'])(
		'uses the muted foreground for %s',
		(color) => {
			expect(resolveSkillIconColors(color)).toEqual({
				light: 'var(--muted-foreground)',
				dark: 'var(--muted-foreground)',
			});
		},
	);
});
