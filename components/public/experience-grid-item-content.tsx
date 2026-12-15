import { ExperienceGridItemLayout } from '@/components/public/experience-grid-item-layout';
import { SkillsPills } from '@/components/public/skills-pills';
import { safeWebUrl } from '@/lib/security/urls';
import type { PublicExperienceData } from '@/lib/types';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC',
});

export function ExperienceGridItemContent({ experience }: { experience: PublicExperienceData }) {
	const dates = experience.startDate
		? `${dateFormatter.format(experience.startDate)} – ${experience.endDate ? dateFormatter.format(experience.endDate) : 'Present'}`
		: experience.endDate
			? dateFormatter.format(experience.endDate)
			: null;
	const metadata = [dates, experience.location].filter(Boolean).join(' · ');
	const skills = experience.experienceSkills.map(({ skill }) => skill);

	return (
		<ExperienceGridItemLayout
			role={experience.role}
			company={experience.company}
			experienceTitle={`${experience.role} at ${experience.company}`}
			companyUrl={safeWebUrl(experience.companyUrl)}
			companyLogoUrl={experience.companyLogoBlobUrl}
			metadata={metadata}
			description={experience.description}
			skills={skills.length ? <SkillsPills skills={skills} limit={5} /> : null}
			compactSkills={skills.length > 1 ? <SkillsPills skills={skills} limit={1} /> : null}
			fullSkills={
				<SkillsPills
					skills={skills}
					className="**:data-[slot=badge]:max-w-full **:data-[slot=badge]:wrap-anywhere **:data-[slot=badge]:whitespace-normal"
				/>
			}
		/>
	);
}
