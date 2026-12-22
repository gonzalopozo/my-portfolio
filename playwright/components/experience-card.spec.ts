import type { Locator } from '@playwright/test';
import sharp from 'sharp';
import {
	experienceLogoUrl,
	longExperienceDescription,
	longSkillName,
} from '../gallery/fixture-data';
import { expect, test } from './fixtures';
import { bounds, fitsWithin } from './geometry';

test.describe.configure({ mode: 'parallel' });

const previewSelector = '[data-slot="experience-description-preview"]';
const frontendReadMoreName = 'Read more about Frontend Engineer at Example Studio';
const fullStackTitle = 'Full-Stack Developer at Example Studio';

function countLines(description: Locator) {
	return description.evaluate((text) => {
		const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
		return Math.round(text.clientHeight / lineHeight);
	});
}

test('mobile cards add an ellipsis and Read more when text exceeds six lines', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 700, height: 900 });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Frontend Engineer' });
	const trigger = card.getByRole('button', { name: frontendReadMoreName });
	const preview = card.locator(previewSelector);
	const measurement = card.locator('[data-slot="experience-description-measurement"]');
	await expect.poll(() => countLines(preview)).toBe(6);
	await expect.poll(() => countLines(measurement)).toBe(6);
	await expect(trigger).toHaveCount(0);

	await page.setViewportSize({ width: 390, height: 850 });
	await expect.poll(() => countLines(measurement)).toBe(7);
	await expect.poll(() => countLines(preview)).toBe(6);
	await expect(preview).toHaveCSS('-webkit-line-clamp', '6');
	await expect(trigger).toHaveCSS('text-decoration-line', 'underline');
	const city = card.getByRole('link', { name: 'Madrid', exact: true });
	const mapsUrl = 'https://maps.app.goo.gl/fixture-madrid';
	await expect(city).toHaveAttribute('href', mapsUrl);
	await expect(city).toHaveCSS('text-decoration-line', 'underline');
	const previewBox = await bounds(preview);
	const triggerBox = await bounds(trigger);
	expect(triggerBox.height).toBeGreaterThanOrEqual(44);
	expect(triggerBox.width).toBeGreaterThanOrEqual(44);
	expect(triggerBox.y).toBeCloseTo(previewBox.y + previewBox.height, 0);
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Frontend Engineer at Example Studio' });
	await expect(dialog).toBeVisible();
	const dialogCity = dialog.getByRole('link', { name: 'Madrid', exact: true });
	await expect(dialogCity).toHaveAttribute('href', mapsUrl);
	await expect(dialogCity).toHaveAttribute('target', '_blank');
	await expect(dialogCity).toHaveCSS('text-decoration-line', 'underline');

	await page.setViewportSize({ width: 700, height: 900 });
	await expect(card.locator('[aria-haspopup="dialog"]')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(card.getByRole('heading', { name: 'Frontend Engineer' })).toBeFocused();
});

test('a tight fixed card keeps Read more reachable when no preview line fits', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Frontend Engineer' });
	const preview = card.locator(previewSelector);
	// Give the description area room for the button and less than one line of text.
	await card.evaluate((element, selector) => {
		const frame = element.parentElement;
		const previewSpace = element.querySelector(selector)?.parentElement;
		if (!frame || !previewSpace) throw new Error('Experience card layout is missing.');
		const cardHeight = element.getBoundingClientRect().height;
		const previewHeight = previewSpace.getBoundingClientRect().height;
		frame.style.height = `${cardHeight - previewHeight + 48}px`;
	}, previewSelector);

	const trigger = card.getByRole('button', { name: frontendReadMoreName });
	await expect(preview).toBeHidden();
	expect(fitsWithin(await bounds(trigger), await bounds(card))).toBe(true);
	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Frontend Engineer at Example Studio' });
	await expect(dialog).toBeVisible();
});

test('long text opens outside the fixed card with a scrollable body and a reachable ending', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Full-Stack Developer' });
	const neighbor = story.locator('[data-slot="card"]').filter({ hasText: 'Frontend Engineer' });
	const trigger = card.getByRole('button', {
		name: `Read more about ${fullStackTitle}`,
	});
	const cardBefore = await bounds(card);
	const neighborBefore = await bounds(neighbor);
	expect(cardBefore.height).toBe(287);
	expect(fitsWithin(await bounds(trigger), cardBefore)).toBe(true);
	const lightTriggerColor = await trigger.evaluate((button) => getComputedStyle(button).color);
	await page.locator('html').evaluate((html) => html.classList.add('dark'));
	await expect(trigger).not.toHaveCSS('color', lightTriggerColor);
	await expect(trigger).toHaveCSS('text-decoration-line', 'underline');
	expect(
		await card.evaluate((element) =>
			[element, ...element.querySelectorAll('*')].some((child) =>
				/^(auto|scroll)$/.test(getComputedStyle(child).overflowY),
			),
		),
	).toBe(false);

	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: fullStackTitle });
	const details = dialog.getByRole('region', { name: 'Experience details' });
	await expect(dialog.getByRole('heading', { name: fullStackTitle })).toBeFocused();
	await expect.poll(() => details.evaluate((region) => region.scrollTop)).toBe(0);
	const description = details.getByText('End of the experience description.', { exact: false });
	await expect(description).toHaveText(longExperienceDescription);
	await expect(details.getByText('Docker', { exact: true })).toBeAttached();
	await expect(details).toHaveCSS('overflow-y', 'auto');
	const endingIsReachable = await description.evaluate((element) => {
		const scroller = element.closest('[role="region"]');
		const text = element.lastChild;
		if (!scroller || !(text instanceof Text)) return false;
		scroller.scrollTop = scroller.scrollHeight;
		const range = document.createRange();
		range.setStart(text, text.length - 1);
		range.setEnd(text, text.length);
		const ending = range.getBoundingClientRect();
		const viewport = scroller.getBoundingClientRect();
		return ending.top >= viewport.top && ending.bottom <= viewport.bottom;
	});
	expect(endingIsReachable).toBe(true);
	await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport();
	expect(await bounds(card)).toEqual(cardBefore);
	expect(await bounds(neighbor)).toEqual(neighborBefore);

	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
	await expect(trigger).not.toHaveCSS('box-shadow', 'none');
	expect(await bounds(card)).toEqual(cardBefore);
});

test('focuses and scrolls the shared dialog according to the active trigger', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Full-Stack Developer' });
	await card.evaluate((element) => {
		const frame = element.parentElement;
		if (!frame) throw new Error('Experience card frame is missing.');
		frame.style.height = '460px';
	});

	const readMore = card.getByRole('button', { name: `Read more about ${fullStackTitle}` });
	const regular = card.getByRole('button', { name: `+1 more skill for ${fullStackTitle}` });
	const compact = card.getByRole('button', { name: `+5 more skills for ${fullStackTitle}` });
	await expect(regular).toBeVisible();
	const dialogId = await readMore.getAttribute('aria-controls');
	expect(dialogId).toBeTruthy();
	expect(await regular.getAttribute('aria-controls')).toBe(dialogId);
	const dialog = page.getByRole('dialog', { name: fullStackTitle });
	const details = dialog.getByRole('region', { name: 'Experience details' });
	const skillsHeading = dialog.getByRole('heading', { name: 'Skills', level: 3 });
	const description = details.getByText('End of the experience description.', { exact: false });

	for (const { trigger, key } of [
		{ trigger: regular, key: 'Space' },
		{ trigger: readMore, key: 'Enter' },
	]) {
		await trigger.press(key);
		await expect(page.getByRole('dialog')).toHaveCount(1);
		await expect(description).toHaveText(longExperienceDescription);
		await expect(dialog.locator('[data-slot="badge"]')).toHaveCount(6);
		await expect(dialog.getByText('Docker', { exact: true })).toBeAttached();
		if (trigger === regular) {
			await expect(skillsHeading).toBeFocused();
			await expect(skillsHeading).toBeInViewport({ ratio: 1 });
			expect(await details.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
		} else {
			await expect(dialog.getByRole('heading', { name: fullStackTitle })).toBeFocused();
			await expect.poll(() => details.evaluate((region) => region.scrollTop)).toBe(0);
		}
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(trigger).toBeFocused();
	}

	await regular.click();
	await expect(skillsHeading).toBeFocused();
	await card.evaluate((element) => {
		const frame = element.parentElement;
		if (!frame) throw new Error('Experience card frame is missing.');
		frame.style.height = '240px';
	});
	const measurementButton = card.locator(
		'[inert][aria-hidden="true"] button[aria-label^="+1 more"]',
	);
	await expect(measurementButton).toHaveCount(1);
	await page.mouse.click(1, 1);
	await expect(dialog).toBeHidden();
	await expect(card.getByRole('heading', { name: 'Full-Stack Developer' })).toBeFocused();
	await expect(card.getByRole('button', { name: /more skills? for/ })).toHaveCount(1);
	await expect(regular).toHaveCount(0);
	expect(
		await measurementButton.evaluate((element) => {
			if (!(element instanceof HTMLButtonElement)) return false;
			element.focus();
			return document.activeElement === element;
		}),
	).toBe(false);
	await compact.press('Enter');
	await expect(skillsHeading).toBeFocused();
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(compact).toBeFocused();

	await page.setViewportSize({ width: 390, height: 850 });
	await expect(regular).toBeVisible();
	await expect(compact).toHaveCount(0);
	await expect(measurementButton).toHaveCount(0);
});

test.describe('touch skill previews', () => {
	test.use({ hasTouch: true });

	test('fits the long skill and overflow button on mobile and desktop', async ({
		mount,
		page,
	}) => {
		await page.setViewportSize({ width: 320, height: 850 });
		const story = await mount('experience-description');
		const card = story
			.locator('[data-slot="card"]')
			.filter({ hasText: 'Full-Stack Developer' });
		const trigger = card.getByRole('button', { name: /more skills? for/ });
		const skill = card.getByText(longSkillName, { exact: true }).filter({ visible: true });

		for (const { width, frameWidth, label } of [
			{ width: 320, frameWidth: 288, label: '+1 more' },
			{ width: 1280, frameWidth: 360, label: '+5 more' },
		]) {
			await page.setViewportSize({ width, height: 850 });
			await card.evaluate((element, size) => {
				const frame = element.parentElement;
				if (!frame) throw new Error('Experience card frame is missing.');
				frame.style.width = `${size}px`;
			}, frameWidth);
			await expect(trigger).toHaveCount(1);
			await expect(trigger).toHaveText(label);
			const cardBox = await bounds(card);
			const triggerBox = await bounds(trigger);
			expect(triggerBox.width).toBeGreaterThanOrEqual(44);
			expect(triggerBox.height).toBeGreaterThanOrEqual(44);
			expect(fitsWithin(triggerBox, cardBox)).toBe(true);
			expect(fitsWithin(await bounds(skill), cardBox)).toBe(true);
			const skillFits = await skill.evaluate(
				(pill) =>
					pill.scrollWidth <= pill.clientWidth && pill.scrollHeight <= pill.clientHeight,
			);
			expect(skillFits).toBe(true);
			const overlapsSkill = await trigger.evaluate((button) => {
				const target = button.getBoundingClientRect();
				const pills = button.parentElement?.querySelectorAll('[data-slot="badge"]') ?? [];
				return Array.from(pills).some((pill) => {
					const box = pill.getBoundingClientRect();
					return (
						box.left < target.right &&
						target.left < box.right &&
						box.top < target.bottom &&
						target.top < box.bottom
					);
				});
			});
			expect(overlapsSkill).toBe(false);
			const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
			expect(pageWidth).toBeLessThanOrEqual(width);
		}
	});
});

test('the logo reserves space only in the responsive heading', async ({ mount, page }) => {
	const image = await sharp({
		create: { width: 168, height: 48, channels: 4, background: '#276e58a0' },
	})
		.webp()
		.toBuffer();
	await page.route(experienceLogoUrl, (route) =>
		route.fulfill({ contentType: 'image/webp', body: image }),
	);
	await page.setViewportSize({ width: 1280, height: 900 });
	const story = await mount('experience-logo');
	const card = story.locator('[data-slot="card"]');
	const logo = card.locator('[data-slot="experience-company-logo"]');
	const heading = card.getByRole('heading', { name: /Senior Engineering Lead/ });
	const measurement = card.locator('[data-slot="experience-description-measurement"]');
	const trigger = card.getByRole('button', { name: /Read more about Senior Engineering Lead/ });
	const img = logo.locator('img');
	await expect
		.poll(() =>
			img.evaluate((element) =>
				element instanceof HTMLImageElement ? element.naturalWidth : 0,
			),
		)
		.toBe(168);
	await expect(img).toHaveAttribute('alt', '');
	await expect(img).toHaveCSS('object-fit', 'contain');
	await expect(
		card.getByRole('button', { name: /\+5 more skills for Senior Engineering Lead/ }),
	).toBeVisible();

	for (const { width, logoSize } of [
		{ width: 1280, logoSize: 56 },
		{ width: 390, logoSize: 44 },
	]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(logo).toHaveCSS('width', `${logoSize}px`);
		await expect(logo).toHaveCSS('height', `${logoSize}px`);
		const headingBox = await bounds(heading);
		const logoBox = await bounds(logo);
		expect(headingBox.y).toBeCloseTo(logoBox.y, 0);
		expect(headingBox.x + headingBox.width + 16).toBeCloseTo(logoBox.x, 0);
		expect(fitsWithin(logoBox, await bounds(card))).toBe(true);
		const descriptionRight = await measurement.evaluate(
			(element) => element.getBoundingClientRect().right,
		);
		expect(descriptionRight).toBeCloseTo(logoBox.x + logoSize, 0);
		expect(fitsWithin(await bounds(trigger), await bounds(card))).toBe(true);
	}
	const surface = await logo.evaluate((element) => getComputedStyle(element).backgroundColor);
	await page.locator('html').evaluate((html) => html.classList.add('dark'));
	await expect(logo).toHaveCSS('background-color', surface);
	await expect(img).toBeVisible();

	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: /Senior Engineering Lead/ });
	await expect(dialog).toBeVisible();
	await expect(dialog.locator('img')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
});

test('a broken logo disappears and gives its width back to the heading', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 850 });
	const brokenResponse = Promise.withResolvers<void>();
	await page.route(experienceLogoUrl, async (route) => {
		await brokenResponse.promise;
		await route.fulfill({ status: 404 });
	});
	const story = await mount('experience-logo');
	const heading = story.getByRole('heading', { name: /Senior Engineering Lead/ });
	const logo = story.locator('[data-slot="experience-company-logo"]');
	let reservedWidth: number;
	try {
		await expect(logo).toBeVisible();
		reservedWidth = (await bounds(heading)).width;
	} finally {
		brokenResponse.resolve();
	}
	await expect(logo).toHaveCount(0);
	expect((await bounds(heading)).width).toBeCloseTo(reservedWidth + 44 + 16, 0);
	await expect(story.getByRole('button', { name: /Read more/ })).toBeVisible();
});
