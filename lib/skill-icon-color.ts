// Relative luminance of the light and dark --card tokens in app/globals.css.
// Converted from OKLCH to linear sRGB without rounding the RGB channels.
export const SKILL_ICON_CARD_LUMINANCE = {
	light: 0.9917188312220825, // oklch(0.997231 0.002847 84.558727)
	dark: 0.013920185265753412, // oklch(0.240743 0.004846 67.594831)
} as const;

const MUTED_COLOR = 'var(--muted-foreground)';

function linearize(channel: number) {
	const srgb = channel / 255;
	return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function getRelativeLuminance(red: number, green: number, blue: number) {
	return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

export function getContrastRatio(firstLuminance: number, secondLuminance: number) {
	const lighter = Math.max(firstLuminance, secondLuminance);
	const darker = Math.min(firstLuminance, secondLuminance);
	return (lighter + 0.05) / (darker + 0.05);
}

export function hasSkillIconContrast(iconLuminance: number, cardLuminance: number) {
	return getContrastRatio(iconLuminance, cardLuminance) >= 3;
}

export function resolveSkillIconColors(color: string | null | undefined) {
	if (!color || !/^#[0-9a-f]{6}$/i.test(color)) {
		return { light: MUTED_COLOR, dark: MUTED_COLOR };
	}

	const luminance = getRelativeLuminance(
		Number.parseInt(color.slice(1, 3), 16),
		Number.parseInt(color.slice(3, 5), 16),
		Number.parseInt(color.slice(5, 7), 16),
	);
	return {
		light: hasSkillIconContrast(luminance, SKILL_ICON_CARD_LUMINANCE.light) ? color : '#000000',
		dark: hasSkillIconContrast(luminance, SKILL_ICON_CARD_LUMINANCE.dark) ? color : '#ffffff',
	};
}
