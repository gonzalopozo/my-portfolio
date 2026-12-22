import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExperienceGridItemContent } from '@/components/public/experience-grid-item-content';
import { PortfolioSectionProvider } from '@/components/public/portfolio-section-provider';
import type { PublicExperienceData } from '@/lib/types';

vi.mock('@/components/public/dynamic-icon', () => ({ DynamicIcon: () => null }));

const experience: PublicExperienceData = {
	id: 1,
	role: 'Frontend Engineer',
	company: 'Example Studio',
	description: 'Built accessible portfolio interfaces.',
	companyUrl: 'https://example.com',
	companyLogoBlobUrl: null,
	location: 'Madrid',
	googleMapsUrl: null,
	startDate: new Date('2023-01-01'),
	endDate: null,
	order: 0,
	createdAt: new Date('2023-01-01'),
	updatedAt: new Date('2023-01-01'),
	experienceSkills: [{ skill: { id: 1, name: 'React', icon: null, customIconUrl: null } }],
};
const experienceTitle = 'Frontend Engineer at Example Studio';
const readMoreName = `Read more about ${experienceTitle}`;
const moreSkillsName = /more skills? for Frontend Engineer at Example Studio/;
const previewSelector = '[data-slot="experience-description-preview"]';
const measurementSelector = '[data-slot="experience-description-measurement"]';

let notifyResize: () => void;

function renderWithSkills(count: number) {
	const experienceSkills = Array.from({ length: count }, (_, index) => ({
		skill: { id: index + 1, name: `Skill ${index + 1}`, icon: null, customIconUrl: null },
	}));
	const { container } = render(
		<NuqsTestingAdapter>
			<PortfolioSectionProvider>
				<ExperienceGridItemContent experience={{ ...experience, experienceSkills }} />
			</PortfolioSectionProvider>
		</NuqsTestingAdapter>,
	);
	const measurement = container.querySelector<HTMLParagraphElement>(measurementSelector);
	const space = measurement?.parentElement;
	if (!measurement || !space) throw new Error('Experience measurements are missing.');

	return { container, experienceSkills, measurement, space };
}

beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: ResizeObserverCallback) {
				notifyResize = () => callback([], this);
			}
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.history.replaceState(null, '', '/');
});

describe('experience card content', () => {
	it('renders the record, ongoing dates, company link, and related skills', async () => {
		render(
			<NuqsTestingAdapter>
				<PortfolioSectionProvider>
					<ExperienceGridItemContent experience={experience} />
				</PortfolioSectionProvider>
			</NuqsTestingAdapter>,
		);
		expect(screen.getByRole('heading', { name: 'Frontend Engineer' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Example Studio' }).getAttribute('href')).toBe(
			'https://example.com/',
		);
		expect(screen.getByText('Jan 2023 – Present · Madrid')).toBeTruthy();
		expect(screen.getByText('React')).toBeTruthy();
		expect(
			screen.getByText(experience.description, { selector: previewSelector }),
		).toBeVisible();
		const sectionButton = screen.getByRole('button', { name: 'View experience' });
		expect(sectionButton).toBeVisible();
		expect(screen.queryByRole('button', { name: readMoreName })).toBeNull();
		await userEvent.click(sectionButton);
		expect(screen.queryByRole('button', { name: 'View experience' })).toBeNull();
	});

	it('omits missing metadata and keeps the description available in category views', () => {
		window.history.replaceState(null, '', '/?section=Experience');
		render(
			<NuqsTestingAdapter searchParams="?section=Experience">
				<PortfolioSectionProvider>
					<ExperienceGridItemContent
						experience={{
							...experience,
							startDate: null,
							endDate: null,
							location: null,
							companyUrl: null,
							experienceSkills: [],
						}}
					/>
				</PortfolioSectionProvider>
			</NuqsTestingAdapter>,
		);
		expect(screen.queryByRole('link')).toBeNull();
		expect(screen.queryByText(/Present/)).toBeNull();
		expect(screen.queryByRole('button', { name: 'View experience' })).toBeNull();
		expect(
			screen.getByText(experience.description, { selector: previewSelector }),
		).toBeVisible();
	});

	it.each([
		{ count: 3, overflows: false, compact: false, more: null },
		{ count: 5, overflows: false, compact: false, more: null },
		{ count: 20, overflows: false, compact: false, more: '+15 more' },
		{ count: 3, overflows: true, compact: false, more: null },
		{ count: 20, overflows: true, compact: false, more: '+15 more' },
		{ count: 20, overflows: true, compact: true, more: '+19 more' },
		{ count: 6, overflows: false, compact: false, more: '+1 more' },
		{ count: 30, overflows: false, compact: false, more: '+25 more' },
	])(
		'shows the right controls with $count skills (overflow: $overflows, compact: $compact)',
		({ count, overflows, compact, more }) => {
			const { container, measurement, space } = renderWithSkills(count);
			measurement.style.lineHeight = '20px';
			space.style.flexGrow = '1';
			const zeroHeightSelectors = [
				'[data-slot="experience-heading-space"]',
				'[data-slot="experience-heading-regular"]',
				'[data-slot="experience-skills-space"]',
				'[data-slot="experience-skills-regular"]',
			];
			vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
				this: Element,
			) {
				if (this === space) return new DOMRect(0, 0, 360, compact ? 40 : 120);
				if (this === measurement) return new DOMRect(0, 0, 360, overflows ? 140 : 20);
				if (this.matches('[data-slot="experience-description-action"]')) {
					return new DOMRect(0, 0, 360, 36);
				}
				if (zeroHeightSelectors.some((selector) => this.matches(selector))) {
					return new DOMRect(0, 0, 360, 0);
				}
				return new DOMRect(0, 0, 360, 36);
			});
			act(notifyResize);

			expect(screen.queryAllByRole('button', { name: readMoreName })).toHaveLength(
				overflows ? 1 : 0,
			);
			expect(screen.queryAllByRole('button', { name: moreSkillsName })).toHaveLength(
				more ? 1 : 0,
			);
			expect(
				screen.queryByRole('button', { name: moreSkillsName })?.textContent ?? null,
			).toBe(more);
			const measurementButton = container.querySelector('button[aria-label^="+15 more"]');
			expect(measurementButton?.closest('[inert]')?.getAttribute('aria-hidden') ?? null).toBe(
				more && compact ? 'true' : null,
			);
		},
	);

	it('opens the complete skill list from a short description and restores keyboard focus', async () => {
		const user = userEvent.setup();
		const { experienceSkills, measurement } = renderWithSkills(20);
		measurement.style.lineHeight = '20px';
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 0, 360, 20),
		);
		act(notifyResize);
		expect(screen.queryByRole('button', { name: readMoreName })).toBeNull();
		expect(screen.queryByText('Skill 20')).toBeNull();
		const trigger = screen.getByRole('button', {
			name: `+15 more skills for ${experienceTitle}`,
		});
		trigger.focus();
		await user.keyboard(' ');

		const dialog = within(await screen.findByRole('dialog', { name: experienceTitle }));
		expect(dialog.getByRole('heading', { name: 'Skills', level: 3 })).toHaveFocus();
		expect(dialog.getByText(experience.description)).toBeVisible();
		expect(dialog.getAllByText(/^Skill \d+$/).map((pill) => pill.textContent)).toEqual(
			experienceSkills.map(({ skill }) => skill.name),
		);
		expect(dialog.queryByRole('button', { name: moreSkillsName })).toBeNull();
		await user.keyboard('{Escape}');
		await waitFor(() => expect(trigger).toHaveFocus());
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('opens the complete description only when the text exceeds the preview height', async () => {
		const mapsUrl = 'https://maps.app.goo.gl/fixture-madrid';
		const user = userEvent.setup();
		const description =
			'Built accessible portfolio interfaces.\nDocumented the release workflow.';
		render(
			<NuqsTestingAdapter searchParams="?section=Experience">
				<PortfolioSectionProvider>
					<ExperienceGridItemContent
						experience={{
							...experience,
							description,
							googleMapsUrl: mapsUrl,
							experienceSkills: [],
						}}
					/>
				</PortfolioSectionProvider>
			</NuqsTestingAdapter>,
		);

		const text = screen.getByText(
			'Built accessible portfolio interfaces. Documented the release workflow.',
			{ selector: measurementSelector },
		);
		text.style.lineHeight = '20px';
		expect(text).toHaveAttribute('aria-hidden', 'true');
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 0, 360, 0),
		);
		const textBounds = vi.spyOn(text, 'getBoundingClientRect');
		textBounds.mockReturnValue(new DOMRect(0, 0, 360, 120));
		act(notifyResize);
		expect(screen.queryByRole('button', { name: readMoreName })).toBeNull();

		textBounds.mockReturnValue(new DOMRect(0, 0, 360, 140));
		act(notifyResize);
		const cardLocation = screen.getByRole('link', { name: 'Madrid' });
		expect(cardLocation).toHaveAttribute('href', mapsUrl);
		expect(cardLocation).toHaveAttribute('target', '_blank');
		expect(cardLocation).toHaveAttribute('rel', 'noopener noreferrer');
		const trigger = screen.getByRole('button', { name: readMoreName });
		expect(trigger).toHaveTextContent('Read more');
		trigger.focus();
		await user.keyboard('{Enter}');

		const dialog = await screen.findByRole('dialog', {
			name: 'Frontend Engineer at Example Studio',
		});
		expect(within(dialog).getByRole('link', { name: 'Madrid' })).toHaveAttribute(
			'href',
			mapsUrl,
		);
		const details = within(dialog).getByRole('region', { name: 'Experience details' });
		expect(details.textContent).toContain(description);
		expect(within(dialog).queryByRole('heading', { name: 'Skills' })).toBeNull();
		expect(
			within(dialog).getByRole('heading', { name: 'Frontend Engineer at Example Studio' }),
		).toHaveFocus();
		await user.keyboard('{Escape}');
		await waitFor(() => expect(trigger).toHaveFocus());
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});
