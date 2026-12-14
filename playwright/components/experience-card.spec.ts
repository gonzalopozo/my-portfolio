import { longExperienceDescription } from '../gallery/fixture-data';
import { expect, test } from './fixtures';
import { bounds, fitsWithin } from './geometry';

test('mobile cards show six lines inline and add the reading action when text wraps further', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 700, height: 900 });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Frontend Engineer' });
	const trigger = card.getByRole('button', { name: 'Read full description' });
	const description = card.getByText('Worked with designers.', { exact: false });
	const countLines = () =>
		description.evaluate((text) => {
			const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
			return {
				shown: Math.round((text.parentElement?.clientHeight ?? 0) / lineHeight),
				total: Math.round(text.clientHeight / lineHeight),
			};
		});
	await expect.poll(countLines).toEqual({ shown: 6, total: 6 });
	await expect(trigger).toHaveCount(0);

	await page.setViewportSize({ width: 390, height: 850 });
	await expect.poll(countLines).toEqual({ shown: 6, total: 7 });
	await expect(trigger).toBeVisible();
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Frontend Engineer at Example Studio' });
	await expect(dialog).toBeVisible();

	await page.setViewportSize({ width: 700, height: 900 });
	await expect(card.locator('[aria-haspopup="dialog"]')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(card.getByRole('heading', { name: 'Frontend Engineer' })).toBeFocused();
});

test('long text opens outside the fixed card with a scrollable body and a reachable ending', async ({
	mount,
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const story = await mount('experience-description');
	const card = story.locator('[data-slot="card"]').filter({ hasText: 'Full-Stack Developer' });
	const neighbor = story.locator('[data-slot="card"]').filter({ hasText: 'Frontend Engineer' });
	const trigger = card.getByRole('button', { name: 'Read full description' });
	const cardBefore = await bounds(card);
	const neighborBefore = await bounds(neighbor);
	expect(cardBefore.height).toBe(287);
	expect(fitsWithin(await bounds(trigger), cardBefore)).toBe(true);
	expect(
		await card.evaluate((element) =>
			[element, ...element.querySelectorAll('*')].some((child) =>
				/^(auto|scroll)$/.test(getComputedStyle(child).overflowY),
			),
		),
	).toBe(false);

	await trigger.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Full-Stack Developer at Example Studio' });
	const details = dialog.getByRole('region', { name: 'Experience details' });
	const description = details.getByText('End of the experience description.', { exact: false });
	await expect(description).toHaveText(longExperienceDescription);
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
	expect(await bounds(card)).toEqual(cardBefore);
});
