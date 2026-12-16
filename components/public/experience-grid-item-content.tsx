import { ExperienceSkillsTrigger } from '@/components/public/experience-dialog-trigger';
import { ExperienceGridItemLayout } from '@/components/public/experience-grid-item-layout';
import { SkillsPills } from '@/components/public/skills-pills';
import { safeGoogleMapsUrl } from '@/lib/security/google-maps-url';
import { safeWebUrl } from '@/lib/security/urls';
import type { PublicExperienceData } from '@/lib/types';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC',
});

const skillWrapping =
	'**:data-[slot=badge]:max-w-full **:data-[slot=badge]:wrap-anywhere **:data-[slot=badge]:whitespace-normal';
const previewSkillClasses = `${skillWrapping} *:items-center`;
const compactSkillClasses = `${previewSkillClasses} md:*:flex-nowrap md:**:data-[slot=badge]:min-w-0 md:**:data-[slot=badge]:shrink`;

export function ExperienceGridItemContent({ experience }: { experience: PublicExperienceData }) {
	const dates = experience.startDate
		? `${dateFormatter.format(experience.startDate)} – ${experience.endDate ? dateFormatter.format(experience.endDate) : 'Present'}`
		: experience.endDate
			? dateFormatter.format(experience.endDate)
			: null;
	const location = experience.location;
	const locationUrl = location ? safeGoogleMapsUrl(experience.googleMapsUrl) : undefined;
	const skills = experience.experienceSkills.map(({ skill }) => skill);
	const experienceTitle = `${experience.role} at ${experience.company}`;
	const renderOverflow = (hiddenCount: number) => (
		<ExperienceSkillsTrigger hiddenCount={hiddenCount} experienceTitle={experienceTitle} />
	);

	return (
		<ExperienceGridItemLayout
			role={experience.role}
			company={experience.company}
			experienceTitle={experienceTitle}
			companyUrl={safeWebUrl(experience.companyUrl)}
			companyLogoUrl={experience.companyLogoBlobUrl}
			dates={dates}
			location={location}
			locationUrl={locationUrl}
			description={experience.description}
			skills={
				skills.length ? (
					<SkillsPills
						skills={skills}
						limit={5}
						className={previewSkillClasses}
						renderOverflow={renderOverflow}
					/>
				) : null
			}
			compactSkills={
				skills.length > 1 ? (
					<SkillsPills
						skills={skills}
						limit={1}
						className={compactSkillClasses}
						renderOverflow={renderOverflow}
					/>
				) : null
			}
			fullSkills={
				skills.length ? <SkillsPills skills={skills} className={skillWrapping} /> : null
			}
		/>
	);
}
