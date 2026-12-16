'use client';

import Image from 'next/image';
import {
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
	type Ref,
	type RefObject,
} from 'react';
import { ExperienceDialogTrigger } from '@/components/public/experience-dialog-trigger';
import {
	ExperienceDialogActivationContext,
	type ExperienceDialogActivation,
} from '@/components/public/experience-dialog-activation-context';
import { GridItemShowMoreButton } from '@/components/public/grid-item-show-more-button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const mobilePreviewLines = 6;
const descriptionClassName =
	'text-sm/relaxed wrap-anywhere whitespace-pre-line text-muted-foreground';
const hiddenMeasurement = 'invisible absolute inset-x-0 top-0';
const companyLogoSize = 'size-11 md:size-14';

function measureDescriptionFit({
	space,
	text,
	action,
	headingSpace,
	regularHeading,
	skillSpace,
	regularSkills,
}: {
	space: HTMLDivElement;
	text: HTMLParagraphElement;
	action: HTMLDivElement;
	headingSpace: HTMLDivElement;
	regularHeading: HTMLDivElement;
	skillSpace: HTMLDivElement;
	regularSkills: HTMLDivElement;
}): DescriptionFit | null {
	const { width, height } = space.getBoundingClientRect();
	if (width === 0) return null;

	const lineHeight = parseFloat(window.getComputedStyle(text).lineHeight);
	const textHeight = text.getBoundingClientRect().height;
	const isFixedHeight = window.getComputedStyle(space).flexGrow === '1';
	const actionHeight = action.getBoundingClientRect().height;
	const regularSpace =
		height +
		headingSpace.getBoundingClientRect().height -
		regularHeading.getBoundingClientRect().height +
		skillSpace.getBoundingClientRect().height -
		regularSkills.getBoundingClientRect().height;
	const availableHeight = isFixedHeight ? regularSpace : mobilePreviewLines * lineHeight;
	// Ignore fractional-pixel rounding at an exact fit.
	const tolerance = 0.5;
	const overflows = textHeight > availableHeight + tolerance;
	const compact = isFixedHeight && overflows && regularSpace < actionHeight + lineHeight;
	const previewLines =
		isFixedHeight && overflows
			? Math.max(0, Math.floor((height - actionHeight + tolerance) / lineHeight))
			: null;

	return { overflows, compact, previewLines };
}

interface DescriptionFit {
	overflows: boolean;
	compact: boolean;
	previewLines: number | null;
}

interface ExperienceGridItemLayoutProps {
	role: string;
	company: string;
	experienceTitle: string;
	companyUrl: string | undefined;
	companyLogoUrl: string | null;
	dates: string | null;
	location: string | null;
	locationUrl: string | undefined;
	description: string;
	skills: ReactNode;
	compactSkills: ReactNode;
	fullSkills: ReactNode;
}

function ExperienceCardHeading({
	role,
	companyContent,
	logo,
	metadata,
	compact = false,
	headingRef,
}: {
	role: string;
	companyContent: ReactNode;
	logo: ReactNode;
	metadata: ReactNode;
	compact?: boolean;
	headingRef?: Ref<HTMLHeadingElement>;
}) {
	return (
		<div
			className={cn(
				logo &&
					'grid grid-cols-[minmax(0,1fr)_2.75rem] items-start gap-4 md:grid-cols-[minmax(0,1fr)_3.5rem]',
			)}
		>
			<div className="flex flex-col gap-1.5">
				<h3
					ref={headingRef}
					tabIndex={-1}
					className={cn(
						'text-xl/tight font-bold tracking-tight text-balance wrap-anywhere md:text-2xl/tight',
						compact && 'line-clamp-2',
					)}
				>
					{role}
				</h3>
				<p className={cn('text-sm font-semibold wrap-anywhere', compact && 'truncate')}>
					{companyContent}
				</p>
				{metadata && (
					<p
						className={cn(
							'text-xs wrap-anywhere text-muted-foreground',
							compact && 'truncate',
						)}
					>
						{metadata}
					</p>
				)}
			</div>
			{logo}
		</div>
	);
}

function ExperienceDetailsDialog({
	title,
	companyLink,
	metadata,
	description,
	skills,
	activation,
	restoreFocus,
}: {
	title: string;
	companyLink: ReactNode;
	metadata: ReactNode;
	description: string;
	skills: ReactNode;
	activation: RefObject<ExperienceDialogActivation | null>;
	restoreFocus: () => void;
}) {
	const titleRef = useRef<HTMLHeadingElement>(null);
	const skillsHeadingRef = useRef<HTMLHeadingElement>(null);
	const detailsRef = useRef<HTMLDivElement>(null);

	return (
		<DialogContent
			className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-clip rounded-3xl p-0 pt-12"
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				const details = detailsRef.current;
				const skillsHeading = skillsHeadingRef.current;
				if (activation.current?.intent === 'skills' && skillsHeading && details) {
					skillsHeading.focus({ preventScroll: true });
					// The positioned details region keeps this offset local to the dialog.
					details.scrollTop = skillsHeading.offsetTop;
					return;
				}
				if (details) details.scrollTop = 0;
				titleRef.current?.focus({ preventScroll: true });
			}}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
				restoreFocus();
			}}
		>
			<div
				ref={detailsRef}
				role="region"
				aria-label="Experience details"
				tabIndex={0}
				className="relative flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain px-6 pb-6"
			>
				<div className="flex flex-col gap-1.5">
					<DialogTitle
						ref={titleRef}
						tabIndex={-1}
						className="text-xl/tight wrap-anywhere"
					>
						{title}
					</DialogTitle>
					{companyLink && (
						<p className="text-sm font-semibold wrap-anywhere">{companyLink}</p>
					)}
					<DialogDescription className={metadata ? 'wrap-anywhere' : 'sr-only'}>
						{metadata || 'Experience details'}
					</DialogDescription>
				</div>
				<p className={descriptionClassName}>{description}</p>
				{skills && (
					<div className="flex flex-col gap-2">
						<h3 ref={skillsHeadingRef} tabIndex={-1} className="text-sm font-semibold">
							Skills
						</h3>
						{skills}
					</div>
				)}
			</div>
		</DialogContent>
	);
}

function useCompanyLogo(companyLogoUrl: string | null) {
	const [failedLogo, setFailedLogo] = useState<string>();
	const logo =
		companyLogoUrl && companyLogoUrl !== failedLogo ? (
			<div
				data-slot="experience-company-logo"
				className={cn('rounded-2xl border bg-neutral-50 p-1.5', companyLogoSize)}
			>
				<Image
					src={companyLogoUrl}
					alt=""
					width={168}
					height={168}
					sizes="(min-width: 768px) 42px, 30px"
					className="size-full object-contain"
					onError={() => setFailedLogo(companyLogoUrl)}
				/>
			</div>
		) : null;
	return logo;
}

function renderCompanyLink(company: string, companyUrl: string | undefined) {
	return companyUrl ? (
		<a
			href={companyUrl}
			target="_blank"
			rel="noopener noreferrer"
			className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
		>
			{company}
		</a>
	) : null;
}

function ExperienceDescriptionPreview({
	description,
	previewLines,
}: {
	description: string;
	previewLines: number | null;
}) {
	const previewStyle = {
		'--description-mobile-lines': mobilePreviewLines,
		'--description-desktop-lines': previewLines ?? undefined,
	} as CSSProperties;
	return (
		<p
			data-slot="experience-description-preview"
			className={cn(
				descriptionClassName,
				'shrink-0 max-md:line-clamp-(--description-mobile-lines)',
				previewLines === null && 'md:max-h-full md:overflow-clip',
				previewLines === 0 && 'md:hidden',
				Boolean(previewLines) && 'md:line-clamp-(--description-desktop-lines)',
			)}
			style={previewStyle}
		>
			{description}
		</p>
	);
}

function ExperienceCardHeader({
	fit,
	role,
	companyContent,
	metadata,
	logo,
	headingRef,
	headingSpaceRef,
	regularHeadingRef,
}: {
	fit: DescriptionFit;
	role: string;
	companyContent: ReactNode;
	metadata: ReactNode;
	logo: ReactNode;
	headingRef: Ref<HTMLHeadingElement>;
	headingSpaceRef: RefObject<HTMLDivElement | null>;
	regularHeadingRef: RefObject<HTMLDivElement | null>;
}) {
	return (
		<div
			ref={headingSpaceRef}
			data-slot="experience-heading-space"
			className="relative shrink-0"
		>
			<div
				ref={regularHeadingRef}
				data-slot="experience-heading-regular"
				className={cn(fit.compact && hiddenMeasurement)}
				aria-hidden={fit.compact || undefined}
				inert={fit.compact || undefined}
			>
				<ExperienceCardHeading
					role={role}
					companyContent={companyContent}
					metadata={metadata}
					logo={fit.compact && logo ? <div className={companyLogoSize} /> : logo}
					headingRef={fit.compact ? undefined : headingRef}
				/>
			</div>
			{fit.compact && (
				<ExperienceCardHeading
					role={role}
					companyContent={companyContent}
					metadata={metadata}
					logo={logo}
					compact
					headingRef={headingRef}
				/>
			)}
		</div>
	);
}

function ExperienceDescriptionSection({
	description,
	experienceTitle,
	fit,
	descriptionSpaceRef,
	unclampedDescriptionRef,
	actionRef,
}: {
	description: string;
	experienceTitle: string;
	fit: DescriptionFit;
	descriptionSpaceRef: RefObject<HTMLDivElement | null>;
	unclampedDescriptionRef: RefObject<HTMLParagraphElement | null>;
	actionRef: RefObject<HTMLDivElement | null>;
}) {
	return (
		<div ref={descriptionSpaceRef} className="relative flex min-h-0 flex-col md:flex-1">
			<ExperienceDescriptionPreview
				description={description}
				previewLines={fit.previewLines}
			/>
			<p
				ref={unclampedDescriptionRef}
				data-slot="experience-description-measurement"
				className={cn(descriptionClassName, hiddenMeasurement)}
				aria-hidden="true"
			>
				{description}
			</p>
			<div
				ref={actionRef}
				data-slot="experience-description-action"
				className={cn(
					'h-11 shrink-0 md:h-9 md:any-pointer-coarse:h-11',
					!fit.overflows && hiddenMeasurement,
				)}
			>
				{fit.overflows && (
					<ExperienceDialogTrigger
						intent="description"
						variant="link"
						aria-label={`Read more about ${experienceTitle}`}
						className="h-full min-w-11 items-start justify-start px-0 pt-1.5 pb-0 underline motion-reduce:transition-none"
					>
						Read more
					</ExperienceDialogTrigger>
				)}
			</div>
		</div>
	);
}

function ExperienceSkillsSection({
	skills,
	condensedSkills,
	skillSpaceRef,
	regularSkillsRef,
}: {
	skills: ReactNode;
	condensedSkills: ReactNode;
	skillSpaceRef: RefObject<HTMLDivElement | null>;
	regularSkillsRef: RefObject<HTMLDivElement | null>;
}) {
	return (
		<div
			ref={skillSpaceRef}
			data-slot="experience-skills-space"
			className={cn('relative shrink-0', !skills && 'hidden')}
		>
			<div
				ref={regularSkillsRef}
				data-slot="experience-skills-regular"
				className={cn(condensedSkills && hiddenMeasurement)}
				aria-hidden={condensedSkills ? true : undefined}
				inert={condensedSkills ? true : undefined}
			>
				{skills}
			</div>
			{condensedSkills}
		</div>
	);
}

function renderLocationMetadata(
	dates: string | null,
	location: string | null,
	locationUrl: string | undefined,
) {
	return (
		(dates || location) && (
			<>
				{dates}
				{dates && location && ' · '}
				{locationUrl ? (
					<a
						href={locationUrl}
						target="_blank"
						rel="noopener noreferrer"
						className="rounded-xs underline underline-offset-2 hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>
						{location}
					</a>
				) : (
					location
				)}
			</>
		)
	);
}

function useExperienceDescriptionFit() {
	const [fit, setFit] = useState<DescriptionFit>({
		overflows: false,
		compact: false,
		previewLines: null,
	});
	const headingRef = useRef<HTMLHeadingElement>(null);
	const headingSpaceRef = useRef<HTMLDivElement>(null);
	const regularHeadingRef = useRef<HTMLDivElement>(null);
	const descriptionSpaceRef = useRef<HTMLDivElement>(null);
	const unclampedDescriptionRef = useRef<HTMLParagraphElement>(null);
	const actionRef = useRef<HTMLDivElement>(null);
	const skillSpaceRef = useRef<HTMLDivElement>(null);
	const regularSkillsRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const space = descriptionSpaceRef.current;
		const text = unclampedDescriptionRef.current;
		const action = actionRef.current;
		const headingSpace = headingSpaceRef.current;
		const regularHeading = regularHeadingRef.current;
		const skillSpace = skillSpaceRef.current;
		const regularSkills = regularSkillsRef.current;
		if (
			!space ||
			!text ||
			!action ||
			!headingSpace ||
			!regularHeading ||
			!skillSpace ||
			!regularSkills
		) {
			return;
		}

		const elements = [
			space,
			text,
			action,
			headingSpace,
			regularHeading,
			skillSpace,
			regularSkills,
		];
		const observer = new ResizeObserver(() => {
			const nextFit = measureDescriptionFit({
				space,
				text,
				action,
				headingSpace,
				regularHeading,
				skillSpace,
				regularSkills,
			});
			if (!nextFit) return;
			setFit((previous) =>
				previous.overflows === nextFit.overflows &&
				previous.compact === nextFit.compact &&
				previous.previewLines === nextFit.previewLines
					? previous
					: nextFit,
			);
		});
		elements.forEach((element) => observer.observe(element));
		return () => observer.disconnect();
	}, []);

	return {
		fit,
		headingRef,
		headingSpaceRef,
		regularHeadingRef,
		descriptionSpaceRef,
		unclampedDescriptionRef,
		actionRef,
		skillSpaceRef,
		regularSkillsRef,
	};
}

export function ExperienceGridItemLayout({
	role,
	company,
	experienceTitle,
	companyUrl,
	companyLogoUrl,
	dates,
	location,
	locationUrl,
	description,
	skills,
	compactSkills,
	fullSkills,
}: ExperienceGridItemLayoutProps) {
	const {
		fit,
		headingRef,
		headingSpaceRef,
		regularHeadingRef,
		descriptionSpaceRef,
		unclampedDescriptionRef,
		actionRef,
		skillSpaceRef,
		regularSkillsRef,
	} = useExperienceDescriptionFit();
	const activation = useRef<ExperienceDialogActivation | null>(null);

	const companyLink = renderCompanyLink(company, companyUrl);

	const logo = useCompanyLogo(companyLogoUrl);
	const metadata = renderLocationMetadata(dates, location, locationUrl);
	const headingProps = { role, companyContent: companyLink ?? company, metadata };
	const condensedSkills = fit.compact ? compactSkills : null;

	function registerActivation(nextActivation: ExperienceDialogActivation) {
		activation.current = nextActivation;
	}

	function restoreFocus() {
		const button = activation.current?.button;
		activation.current = null;
		if (button?.isConnected && !button.closest('[inert]')) {
			button.focus({ preventScroll: true });
			if (document.activeElement === button) return;
		}
		headingRef.current?.focus({ preventScroll: true });
	}

	return (
		<Dialog>
			<ExperienceDialogActivationContext value={registerActivation}>
				<div className="group/experience flex min-h-0 min-w-0 flex-col gap-4 p-5 md:size-full md:gap-3 md:overflow-clip md:px-6">
					<div className="flex min-h-0 flex-1 flex-col gap-1.5">
						<ExperienceCardHeader
							fit={fit}
							role={role}
							companyContent={headingProps.companyContent}
							metadata={metadata}
							logo={logo}
							headingRef={headingRef}
							headingSpaceRef={headingSpaceRef}
							regularHeadingRef={regularHeadingRef}
						/>
						<ExperienceDescriptionSection
							description={description}
							experienceTitle={experienceTitle}
							fit={fit}
							descriptionSpaceRef={descriptionSpaceRef}
							unclampedDescriptionRef={unclampedDescriptionRef}
							actionRef={actionRef}
						/>
					</div>
					<ExperienceSkillsSection
						skills={skills}
						condensedSkills={condensedSkills}
						skillSpaceRef={skillSpaceRef}
						regularSkillsRef={regularSkillsRef}
					/>
					<GridItemShowMoreButton
						variant="experience"
						label="View experience"
						className="min-h-11 w-fit shrink-0 rounded-full px-4 md:h-9 md:min-h-0"
					/>
				</div>
				<ExperienceDetailsDialog
					title={experienceTitle}
					companyLink={companyLink}
					metadata={metadata}
					description={description}
					skills={fullSkills}
					activation={activation}
					restoreFocus={restoreFocus}
				/>
			</ExperienceDialogActivationContext>
		</Dialog>
	);
}
