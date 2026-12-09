import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LastTrackGridItemContent } from '@/components/public/last-track-grid-item-content';
import { MusicCardDesktopContext } from '@/components/public/music-card-desktop-context';
import type { Track } from '@/lib/types';

function createTrack(): Track {
	return {
		isOnline: false,
		trackName: 'Portfolio song',
		artistName: 'Portfolio artist',
		albumName: null,
		artworkUrl: null,
		spotifyUrl: null,
		spotifyArtworkUrl: null,
		playedAtUnix: Math.floor(Date.now() / 1000) - 59,
		playedAtLabel: 'Yesterday',
	};
}

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('music card time', () => {
	it('renders the stable provider label in HTML before hydration', () => {
		const html = renderToStaticMarkup(<LastTrackGridItemContent track={createTrack()} />);
		expect(html).toContain('Yesterday');
		expect(html).toContain('Portfolio song');
	});

	it('updates the relative label after hydration without delaying the card', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-10-26T12:00:00Z'));
		render(<LastTrackGridItemContent track={createTrack()} />);
		expect(screen.getByText('Portfolio song')).toBeInTheDocument();
		expect(screen.getByText('now')).toBeInTheDocument();
		act(() => vi.advanceTimersByTime(60_000));
		expect(screen.getByText('1m')).toBeInTheDocument();
	});
});

it('uses the grid breakpoint to switch between a card link and separate text links', () => {
	const spotifyUrl = 'https://open.spotify.com/track/example';
	const track = { ...createTrack(), spotifyUrl };
	const content = <LastTrackGridItemContent track={track} />;
	const { rerender } = render(
		<MusicCardDesktopContext value={false}>{content}</MusicCardDesktopContext>,
	);

	const cardLink = screen.getByRole('link', { name: /opens spotify/i });
	expect(cardLink).toHaveAttribute('href', spotifyUrl);
	expect(screen.getAllByRole('link')).toHaveLength(1);

	rerender(<MusicCardDesktopContext value>{content}</MusicCardDesktopContext>);

	expect(screen.queryByRole('link', { name: /opens spotify/i })).not.toBeInTheDocument();
	expect(screen.getByText(track.trackName)).toHaveAttribute('href', spotifyUrl);
	expect(screen.getByText('Portfolio artist')).toHaveAttribute('href', spotifyUrl);
});

it('labels a Spotify search as a search and keeps the track available', () => {
	const spotifyUrl = 'https://open.spotify.com/search/Portfolio%20song';
	render(<LastTrackGridItemContent track={{ ...createTrack(), spotifyUrl }} />);
	const searchLink = screen.getByRole('link', { name: /search spotify/i });
	expect(searchLink).toHaveAttribute('href', spotifyUrl);
	expect(searchLink).toContainElement(screen.getByText('Portfolio song'));
});

it('keeps the track visible when the artwork fails to load', () => {
	render(
		<LastTrackGridItemContent track={{ ...createTrack(), artworkUrl: '/missing-cover.png' }} />,
	);
	fireEvent.error(screen.getByAltText(''));
	expect(screen.queryByAltText('')).not.toBeInTheDocument();
	expect(screen.getByText('Portfolio song')).toBeVisible();
});
