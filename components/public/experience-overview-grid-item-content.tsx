import { safeWebUrl } from '@/lib/security/urls';
import type { CSSProperties } from 'react';
import { DynamicIcon } from '@/components/public/dynamic-icon';
import { GridItemShowMoreButton } from '@/components/public/grid-item-show-more-button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { getPublicUsedSkills } from '@/lib/queries/skills';
import { resolveSkillIconColors } from '@/lib/skill-icon-color';
import { cn } from '@/lib/utils';

type UsedSkill = Awaited<ReturnType<typeof getPublicUsedSkills>>[number];

function TechMarquee({ skills }: { skills: UsedSkill[] }) {
	if (skills.length === 0) return null;
	const coloredSkills = skills.map((skill) => ({
		skill,
		colors: skill.useColor ? resolveSkillIconColors(skill.customColor) : undefined,
	}));
	const visibleLoop = Array.from(
		{ length: Math.max(1, Math.ceil(10 / skills.length)) },
		() => coloredSkills,
	).flat();

	return (
		<TooltipProvider delayDuration={250} skipDelayDuration={150} disableHoverableContent>
			<div
				data-tech-marquee-viewport
				className="relative flex cursor-default overflow-hidden py-2"
			>
				<div
					data-tech-marquee-track
					className="flex w-max animate-tech-marquee items-center gap-2 motion-reduce:animate-none"
					style={{ animationDuration: `${Math.max(8, visibleLoop.length * 0.8)}s` }}
				>
					{[...visibleLoop, ...visibleLoop].map(({ skill, colors }, index) => {
						const copy = Math.floor(index / skills.length);
						const itemKey = `${skill.id}-${copy}`;
						const url = safeWebUrl(skill.url);
						const linkLabel = `Explore ${skill.name}`;
						const isRepeatedCopy = copy > 0;
						const itemClassName =
							'relative flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground';
						const icon = (
							<DynamicIcon
								iconFullName={skill.icon}
								customIconUrl={skill.customIconUrl}
								colors={colors}
								className={cn(
									'size-7.5',
									colors &&
										'text-(--icon-color) [--icon-color:var(--icon-color-light)] md:group-focus-within/grid-item:text-(--icon-color) md:group-hover/grid-item:text-(--icon-color) dark:[--icon-color:var(--icon-color-dark)] md:[@media(hover:hover)_and_(pointer:fine)]:text-muted-foreground',
								)}
							/>
						);
						const style = {
							'--icon-delay': `${Math.min(index % visibleLoop.length, 10) * 35}ms`,
						} as CSSProperties;

						return url ? (
							<Tooltip key={itemKey}>
								<TooltipTrigger asChild>
									<a
										data-tech-marquee-item
										href={url}
										target="_blank"
										rel="noopener noreferrer"
										aria-label={linkLabel}
										aria-hidden={isRepeatedCopy || undefined}
										tabIndex={isRepeatedCopy ? -1 : undefined}
										className={cn(
											itemClassName,
											'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
										)}
										style={style}
									>
										{icon}
									</a>
								</TooltipTrigger>
								<TooltipContent
									side="top"
									className="max-md:hidden [@media(hover:none)]:hidden"
								>
									{linkLabel}
								</TooltipContent>
							</Tooltip>
						) : (
							<span
								key={itemKey}
								data-tech-marquee-item
								aria-hidden={isRepeatedCopy || undefined}
								className={cn(itemClassName, 'cursor-default')}
								style={style}
							>
								{icon}
								<span className="sr-only">{skill.name}</span>
							</span>
						);
					})}
				</div>
			</div>
		</TooltipProvider>
	);
}

export function ExperienceOverviewGridItemContent({ skills }: { skills: UsedSkill[] }) {
	return (
		<div
			className={cn(
				'group/experience grid min-h-0 items-center gap-4 overflow-hidden p-5 md:size-full md:gap-3 md:px-6',
				skills.length ? 'grid-rows-[1fr_auto_auto]' : 'grid-rows-[1fr_auto]',
			)}
		>
			<div className="flex flex-col gap-1.5">
				<h3 className="text-xl/tight font-bold tracking-tight text-balance md:text-2xl/tight">
					Full Stack Developer
				</h3>
				<p className="text-sm/relaxed text-muted-foreground">
					Building modern web applications with cutting-edge technologies and thoughtful
					interfaces.
				</p>
			</div>

			<TechMarquee skills={skills} />

			<GridItemShowMoreButton
				variant="experience"
				label="View experience"
				className="min-h-11 w-fit rounded-full px-4 md:h-9 md:min-h-0"
			/>
		</div>
	);
}
