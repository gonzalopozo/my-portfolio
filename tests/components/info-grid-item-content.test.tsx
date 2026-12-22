import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { InfoGridItemContent } from '@/components/public/info-grid-item-content';
import { PortfolioSectionProvider } from '@/components/public/portfolio-section-provider';

function renderIntroduction(
	infoAboutMe: ComponentProps<typeof InfoGridItemContent>['infoAboutMe'],
	searchParams = '',
) {
	window.history.replaceState(null, '', `/${searchParams}`);
	render(
		<NuqsTestingAdapter searchParams={searchParams}>
			<PortfolioSectionProvider>
				<InfoGridItemContent infoAboutMe={infoAboutMe} />
			</PortfolioSectionProvider>
		</NuqsTestingAdapter>,
	);
}

afterEach(() => {
	cleanup();
	window.history.replaceState(null, '', '/');
});

describe('responsive introduction content', () => {
	it('shows the emoji, complete introduction, status, and both home actions', () => {
		const status =
			'Looking for a thoughtful team building useful, accessible products together.';
		const resumeUrl = 'https://example.com/cv.pdf';
		renderIntroduction({ isEmployed: false, statusMessage: ` ${status} `, resumeUrl });

		expect(
			screen.getByRole('img', { name: 'Gonzalo Pozo, Full Stack Developer' }),
		).toHaveAttribute('src', expect.stringContaining('emoji_me.png'));
		expect(screen.queryByAltText('')).not.toBeInTheDocument();
		fireEvent.mouseEnter(
			screen.getByRole('img', { name: 'Gonzalo Pozo, Full Stack Developer' }),
		);
		const hoverImage = screen.getByAltText('');
		expect(hoverImage).toHaveAttribute('src', expect.stringContaining('emoji_me_hover.png'));
		expect(hoverImage).toHaveAttribute('aria-hidden', 'true');
		expect(screen.getByRole('status')).toHaveTextContent(status);
		expect(screen.getByText(/^I love turning ideas/)).toHaveTextContent(
			/people building it\.$/,
		);
		expect(screen.getByRole('link', { name: 'Download CV' })).toHaveAttribute(
			'href',
			resumeUrl,
		);
		expect(screen.getByRole('button', { name: 'About Me' })).toBeInTheDocument();
	});

	it('keeps the CV and hides the section action in About me', () => {
		const resumeUrl = 'https://example.com/cv.pdf';
		renderIntroduction(
			{ isEmployed: true, statusMessage: ' ', resumeUrl },
			'?section=About+me',
		);

		expect(screen.getByRole('status')).toHaveTextContent('Working');
		expect(screen.getByRole('link', { name: 'Download CV' })).toHaveAttribute(
			'href',
			resumeUrl,
		);
		expect(screen.queryByRole('button', { name: 'About Me' })).not.toBeInTheDocument();
	});

	it.each(['', 'javascript:alert(1)'])('omits an unavailable CV for the URL %j', (resumeUrl) => {
		renderIntroduction({ isEmployed: null, statusMessage: null, resumeUrl });

		expect(screen.getByRole('status')).toHaveTextContent('Open to Work');
		expect(screen.queryByRole('link', { name: 'Download CV' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'About Me' })).toBeInTheDocument();
	});
});
