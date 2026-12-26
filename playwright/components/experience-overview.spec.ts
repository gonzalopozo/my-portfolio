import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { bounds, fitsWithin } from './geometry';
import {
	getContrastRatio,
	getRelativeLuminance,
	SKILL_ICON_CARD_LUMINANCE,
} from '@/lib/skill-icon-color';

test.describe.configure({ mode: 'parallel' });

async function expectCardContrast(icon: Locator, theme: 'light' | 'dark') {
	const pixels = await icon.evaluate((svg) => {
		const card = svg.closest('[data-slot="card"]');
		const canvas = document.createElement('canvas');
		canvas.width = 2;
		canvas.height = 1;
		const context = canvas.getContext('2d');
		if (!card || !context) throw new Error('Expected a rendered card and a canvas context.');
		context.fillStyle = getComputedStyle(svg).fill;
		context.fillRect(0, 0, 1, 1);
		context.fillStyle = getComputedStyle(card).backgroundColor;
		context.fillRect(1, 0, 1, 1);
		return Array.from(context.getImageData(0, 0, 2, 1).data);
	});
	const foreground = getRelativeLuminance(pixels[0], pixels[1], pixels[2]);
	const background = getRelativeLuminance(pixels[4], pixels[5], pixels[6]);
	// Canvas samples are quantized to eight bits per channel.
	expect(background).toBeCloseTo(SKILL_ICON_CARD_LUMINANCE[theme], 2);
	expect(getContrastRatio(foreground, background)).toBeGreaterThanOrEqual(3);
}

test('desktop skill colors follow card hover, keyboard focus and the active theme', async ({
	mount,
	page,
	tabKey,
}) => {
	const story = await mount('experience-overview');
	const heading = story.getByRole('heading', { name: 'Full Stack Developer' });
	const react = story.getByRole('link', { name: 'Explore React', exact: true });
	const icon = react.locator('svg');
	const disabled = story.getByRole('link', { name: 'Explore TypeScript' }).locator('svg');
	const invalid = story.getByRole('link', { name: 'Explore Next.js' }).locator('svg');
	const html = page.locator('html');
	await expect(html).toHaveClass(/\blight\b/);
	const mutedLight = await disabled.evaluate((svg) => getComputedStyle(svg).color);
	await expect(icon).toHaveCSS('color', mutedLight);

	await heading.hover();
	await expect(icon).toHaveCSS('fill', 'rgb(0, 0, 0)');
	await expect(invalid).toHaveCSS('color', mutedLight);
	await expect(disabled).toHaveCSS('color', mutedLight);
	await expectCardContrast(icon, 'light');

	await page.mouse.move(0, 0);
	await expect(icon).toHaveCSS('color', mutedLight);
	await page.keyboard.press(tabKey);
	await expect(react).toBeFocused();
	await expect(icon).toHaveCSS('fill', 'rgb(0, 0, 0)');

	const switcher = story.getByRole('switch', { name: 'Switch to dark theme' });
	await expect(switcher).toBeEnabled();
	await switcher.focus();
	await page.keyboard.press('Space');
	await expect(html).toHaveClass(/\bdark\b/);
	await expect(page.locator('html[data-bb8-theme-reveal]')).toHaveCount(0);
	const mutedDark = await disabled.evaluate((svg) => getComputedStyle(svg).color);
	await expect(icon).toHaveCSS('color', mutedDark);

	await page.keyboard.press(`Shift+${tabKey}`);
	await expect(story.getByRole('button', { name: 'View experience' })).toBeFocused();
	await expect(icon).toHaveCSS('fill', 'rgb(97, 218, 251)');
	await expectCardContrast(icon, 'dark');

	await page.keyboard.press(tabKey);
	await expect(story.getByRole('switch', { name: 'Switch to light theme' })).toBeFocused();
	await expect(icon).toHaveCSS('color', mutedDark);
	await heading.hover();
	await expect(icon).toHaveCSS('fill', 'rgb(97, 218, 251)');
	await expect(invalid).toHaveCSS('color', mutedDark);
	await expect(disabled).toHaveCSS('color', mutedDark);
});

test('mobile skill colors change with the theme without hover or focus', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const story = await mount('experience-overview');
	const track = story.locator('[data-tech-marquee-track]');
	const react = story.getByRole('link', { name: 'Explore React', exact: true });
	const icon = react.locator('svg');
	await expect(track).toHaveCSS('animation-name', 'none');
	await expect(react).not.toBeFocused();
	await expect(icon).toHaveCSS('fill', 'rgb(0, 0, 0)');
	await expectCardContrast(icon, 'light');

	const switcher = story.getByRole('switch', { name: 'Switch to dark theme' });
	await expect(switcher).toBeEnabled();
	await switcher.press('Space');
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);
	await expect(react).not.toBeFocused();
	await expect(icon).toHaveCSS('fill', 'rgb(97, 218, 251)');
	await expectCardContrast(icon, 'dark');
});

test('hovering a visible skill pauses and leaving it resumes the desktop marquee', async ({
	mount,
	page,
}) => {
	const story = await mount('experience-overview');
	const viewport = story.locator('[data-tech-marquee-viewport]');
	const track = story.locator('[data-tech-marquee-track]');
	await expect(track).not.toHaveCSS('animation-name', 'none');
	await expect(track).toHaveCSS('animation-play-state', 'running');
	const point = await viewport.evaluate((element) => {
		const clip = element.getBoundingClientRect();
		for (const skill of element.querySelectorAll('[data-tech-marquee-item]')) {
			const item = skill.getBoundingClientRect();
			const x = item.left + item.width / 2;
			if (x > clip.left + 15 && x < clip.right - 15) {
				return { x, y: item.top + item.height / 2 };
			}
		}
		throw new Error('No skill is visible in the marquee.');
	});
	await page.mouse.move(point.x, point.y);
	await expect(track).toHaveCSS('animation-play-state', 'paused');
	await expect(track.locator('[data-tech-marquee-item]:hover svg')).toHaveCSS('width', '38px');
	await page.mouse.move(0, 0);
	await expect(track).toHaveCSS('animation-play-state', 'running');
});

test('keyboard focus stops the marquee and scrolls the clipped skill links into view', async ({
	mount,
	page,
	tabKey,
}) => {
	const story = await mount('experience-overview');
	const viewport = story.locator('[data-tech-marquee-viewport]');
	const track = viewport.locator('[data-tech-marquee-track]');
	await expect(track).not.toHaveCSS('animation-name', 'none');
	await page.keyboard.press(tabKey);
	await expect(viewport.getByRole('link', { name: 'Explore React', exact: true })).toBeFocused();
	await expect(track).toHaveCSS('animation-name', 'none');
	await expect(viewport).toHaveCSS('overflow-x', 'auto');
	const clippedSkill = viewport.getByRole('link', { name: 'Explore Docker', exact: true });
	expect(fitsWithin(await bounds(clippedSkill), await bounds(viewport))).toBe(false);
	for (const name of ['TypeScript', 'Next.js', 'Tailwind CSS', 'PostgreSQL', 'Docker']) {
		await page.keyboard.press(tabKey);
		const link = viewport.getByRole('link', { name: `Explore ${name}`, exact: true });
		await expect(link).toBeFocused();
	}
	await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
	await expect
		.poll(async () => fitsWithin(await bounds(clippedSkill), await bounds(viewport)))
		.toBe(true);
});
