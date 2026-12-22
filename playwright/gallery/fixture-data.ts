import type { PublicExperienceData, PublicProjectInfo, Skill, Track } from '@/lib/types';

export const longSkillName = 'Distributed application architecture and release engineering';

const experienceEnding = '\nEnd of the experience description.';
export const longExperienceDescription =
	'Built accessible interfaces and documented the release process.\n'
		.repeat(150)
		.slice(0, 9_000)
		.padEnd(10_000 - experienceEnding.length, 'x') + experienceEnding;

export const experience: PublicExperienceData = {
	id: 1,
	role: 'Frontend Engineer',
	company: 'Example Studio',
	companyUrl: null,
	companyLogoBlobUrl: null,
	description: [
		'Built accessible interfaces that helped a distributed team review and publish work.',
		'Reviewed the backlog.',
		'Improved keyboard navigation.',
		'Updated the design tokens.',
		'Maintained release notes.',
		'Worked with designers.',
	].join('\n'),
	location: 'Madrid',
	googleMapsUrl: 'https://maps.app.goo.gl/fixture-madrid',
	startDate: new Date('2024-01-01T00:00:00Z'),
	endDate: null,
	order: 1,
	createdAt: new Date('2024-01-01T00:00:00Z'),
	updatedAt: new Date('2024-01-01T00:00:00Z'),
	experienceSkills: [{ skill: { id: 1, name: 'React', icon: null, customIconUrl: null } }],
};

export const project: PublicProjectInfo = {
	id: 1,
	title: 'A project for exploring the layout of long titles at several container widths',
	description: 'An archive of experiments with responsive documents, layouts, and interfaces.',
	status: 'active',
	url: 'https://projects.example.test/gallery',
	repoUrl: 'https://projects.example.test/repository',
	ogImageUrl: null,
	ogImageBlurDataUrl: null,
	order: 1,
	createdAt: new Date('2024-01-01T00:00:00Z'),
	updatedAt: new Date('2024-02-01T00:00:00Z'),
	projectSkills: ['TypeScript', 'React', 'Node.js', longSkillName, 'CSS'].map((name, index) => ({
		skill: { id: index + 1, name, icon: null, customIconUrl: null },
	})),
};

export const narrowSkills: Skill[] = ['React', 'TypeScript', longSkillName].map((name, index) => ({
	id: index + 1,
	name,
	icon: null,
	customIconUrl: null,
}));

export const track = {
	isOnline: true,
	trackName: 'An exceptionally long track title with multiple words to wrap and truncate',
	artistName: 'Gallery artist',
	albumName: null,
	artworkUrl: '/hobbies/basketball_dark.png',
	spotifyUrl: 'https://open.spotify.com/track/example',
	spotifyArtworkUrl: null,
	playedAtUnix: null,
	playedAtLabel: null,
} satisfies Track;

export const experienceLogoUrl =
	'https://fixture.public.blob.vercel-storage.com/experience-logos/1-123-12345678-1234-1234-1234-123456789abc.webp';
