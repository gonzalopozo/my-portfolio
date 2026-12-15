import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ExperienceOverviewGridItemContent } from '@/components/public/experience-overview-grid-item-content';
import { ExperienceGridItemContent } from '@/components/public/experience-grid-item-content';
import { PortfolioGrid } from '@/components/public/portfolio-grid';
import { ProjectGridItemContent } from '@/components/public/project-grid-item-content';
import { getPublicInfoAboutMe } from '@/lib/queries/about-me';
import { SocialLinkGridItemContent } from '@/components/public/social-link-grid-item-content';
import { LinkIcon, Music } from 'lucide-react';
import { DynamicIcon } from '@/components/public/dynamic-icon';
import { getPublicExperiences } from '@/lib/queries/experiences';
import { getPublicSocialLinks } from '@/lib/queries/social-links';
import { getPublicProjects } from '@/lib/queries/projects';
import { getPublicUsedSkills } from '@/lib/queries/skills';
import { getMusicState } from '@/lib/queries/music';
import { EMPTY_MUSIC_STATE } from '@/lib/music-public-state';
import { reportMusicIssues } from '@/lib/music-diagnostics';
import { isMusicRedisConfigured } from '@/lib/music-redis';
import { isPanoConfigured } from '@/lib/pano-playback';
import { HobbiesGridItemContent } from '@/components/public/hobbies-grid-item-content';
import { LiveMusicCard } from '@/components/public/live-music-card';
import { MapGridItem } from '@/components/public/map-grid-item';

export const metadata: Metadata = {
	title: 'Gonzalo Pozo - Full Stack Developer',
	description:
		'Portfolio of Gonzalo Pozo, a full stack developer building Next.js, React, TypeScript, and Tailwind CSS web experiences.',
	alternates: {
		canonical: 'https://gonzalopozo.dev',
	},
};

async function MusicCardContent() {
	await connection();
	const enabled = isPanoConfigured();
	const state = await getMusicState().catch((error: unknown) => {
		unstable_rethrow(error);
		reportMusicIssues([
			{ integration: 'pano', operation: 'persistence', code: 'database-error' },
		]);
		return EMPTY_MUSIC_STATE;
	});
	return (
		<LiveMusicCard initialState={state} enabled={enabled} realtime={isMusicRedisConfigured()} />
	);
}

async function PortfolioContent() {
	const [projects, experiences, socialLinks, aboutMe, usedSkills] = await Promise.all([
		getPublicProjects(),
		getPublicExperiences(),
		getPublicSocialLinks(),
		getPublicInfoAboutMe(),
		getPublicUsedSkills(),
	]);

	const projectCards = projects.map((project, index) => ({
		id: `project:${project.id}`,
		content: (
			<ProjectGridItemContent
				project={project}
				variant={index === 2 ? 'horizontal' : 'vertical'}
			/>
		),
	}));
	const experienceCards = experiences.map((experience) => ({
		id: `experience:${experience.id}`,
		content: <ExperienceGridItemContent experience={experience} />,
	}));
	const socialLinkCards = socialLinks.map((socialLink) => ({
		id: `social:${socialLink.id}`,
		content: (
			<SocialLinkGridItemContent
				backgroundColor={socialLink.color}
				url={socialLink.url}
				ariaLabel={`Visit ${socialLink.name}`}
			>
				<DynamicIcon
					iconFullName={socialLink.icon}
					className="size-14"
					fallback={<LinkIcon aria-hidden="true" className="size-14" />}
				/>
			</SocialLinkGridItemContent>
		),
	}));

	return (
		<PortfolioGrid
			hobbiesCard={<HobbiesGridItemContent />}
			mapCard={<MapGridItem />}
			infoAboutMe={aboutMe}
			projectCards={projectCards}
			experienceCards={experienceCards}
			experienceOverviewCard={<ExperienceOverviewGridItemContent skills={usedSkills} />}
			socialLinkCards={socialLinkCards}
			musicCard={
				<Suspense
					fallback={
						<div className="relative grid size-full place-items-center overflow-hidden bg-linear-to-br from-primary/20 via-card to-card">
							<Music className="size-10 text-primary/40" aria-hidden="true" />
							<p
								role="status"
								className="absolute inset-x-3 bottom-3 text-xs text-muted-foreground"
							>
								Loading music
							</p>
						</div>
					}
				>
					<MusicCardContent />
				</Suspense>
			}
		/>
	);
}

export default async function PublicPage() {
	return await PortfolioContent();
}
