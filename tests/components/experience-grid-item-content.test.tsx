import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExperienceGridItemContent } from '@/components/public/experience-grid-item-content';
import { PortfolioSectionProvider } from '@/components/public/portfolio-section-provider';
import type { ExperienceData } from '@/lib/types';

vi.mock('@/components/public/dynamic-icon', () => ({ DynamicIcon: () => null }));

const experience: ExperienceData = {
	id: 1,
	role: 'Frontend Engineer',
	company: 'Example Studio',
	description: 'Built accessible portfolio interfaces.',
	companyUrl: 'https://example.com',
	companyLogo: null,
	location: 'Madrid',
	startDate: new Date('2023-01-01'),
	endDate: null,
	order: 0,
	createdAt: new Date('2023-01-01'),
	updatedAt: new Date('2023-01-01'),
	experienceSkills: [{ skill: { id: 1, name: 'React', icon: null, customIconUrl: null } }],
};

let notifyResize: () => void;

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
		expect(screen.getByText(experience.description)).toBeTruthy();
		const sectionButton = screen.getByRole('button', { name: 'View experience' });
		expect(sectionButton).toBeVisible();
		expect(screen.queryByRole('button', { name: 'Read full description' })).toBeNull();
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
		expect(screen.getByText(experience.description)).toBeVisible();
	});

	it('opens the complete description only when the text exceeds the preview height', async () => {
		const user = userEvent.setup();
		const description =
			'Built accessible portfolio interfaces.\nDocumented the release workflow.';
		render(
			<NuqsTestingAdapter searchParams="?section=Experience">
				<PortfolioSectionProvider>
					<ExperienceGridItemContent experience={{ ...experience, description }} />
				</PortfolioSectionProvider>
			</NuqsTestingAdapter>,
		);

		const text = screen.getByText(
			'Built accessible portfolio interfaces. Documented the release workflow.',
		);
		const preview = text.parentElement;
		if (!preview) throw new Error('The description has no preview element.');
		preview.style.maxHeight = '120px';
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 0, 360, 0),
		);
		const textBounds = vi.spyOn(text, 'getBoundingClientRect');
		textBounds.mockReturnValue(new DOMRect(0, 0, 360, 120));
		act(notifyResize);
		expect(screen.queryByRole('button', { name: 'Read full description' })).toBeNull();

		textBounds.mockReturnValue(new DOMRect(0, 0, 360, 140));
		act(notifyResize);
		const trigger = screen.getByRole('button', { name: 'Read full description' });
		trigger.focus();
		await user.keyboard('{Enter}');

		const dialog = await screen.findByRole('dialog', {
			name: 'Frontend Engineer at Example Studio',
		});
		const details = within(dialog).getByRole('region', { name: 'Experience details' });
		expect(details.textContent).toContain(description);
		expect(
			within(dialog).getByRole('heading', { name: 'Frontend Engineer at Example Studio' }),
		).toHaveFocus();
		await user.keyboard('{Escape}');
		await waitFor(() => expect(trigger).toHaveFocus());
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});
