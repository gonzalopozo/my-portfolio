'use client';

import {
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
	type Ref,
} from 'react';
import { GridItemShowMoreButton } from '@/components/public/grid-item-show-more-button';
import { Button } from '@/components/ui/button';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const descriptionClassName = 'wrap-anywhere whitespace-pre-line text-muted-foreground';

interface DescriptionFit {
	overflows: boolean;
	compact: boolean;
	previewLines: number | null;
}

interface ExperienceGridItemLayoutProps {
	role: string;
	company: string;
	companyUrl: string | undefined;
	metadata: string;
	description: string;
	skills: ReactNode;
	compactSkills: ReactNode;
	fullSkills: ReactNode;
}

function ExperienceCardHeading({
	role,
	companyContent,
	metadata,
	compact = false,
	headingRef,
}: {
	role: string;
	companyContent: ReactNode;
	metadata: string;
	compact?: boolean;
	headingRef?: Ref<HTMLHeadingElement>;
}) {
	return (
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
	);
}

function ExperienceDescriptionDialog({
	title,
	companyLink,
	metadata,
	description,
	skills,
	restoreFocus,
}: {
	title: string;
	companyLink: ReactNode;
	metadata: string;
	description: string;
	skills: ReactNode;
	restoreFocus: () => void;
}) {
	const titleRef = useRef<HTMLHeadingElement>(null);

	return (
		<DialogContent
			className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-clip rounded-3xl p-0 pt-12"
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				titleRef.current?.focus({ preventScroll: true });
			}}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
				restoreFocus();
			}}
		>
			<div
				role="region"
				aria-label="Experience details"
				tabIndex={0}
				className="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain px-6 pb-6"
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
				<p className={cn('text-sm/relaxed', descriptionClassName)}>{description}</p>
				{skills}
			</div>
		</DialogContent>
	);
}

export function ExperienceGridItemLayout({
	role,
	company,
	companyUrl,
	metadata,
	description,
	skills,
	compactSkills,
	fullSkills,
}: ExperienceGridItemLayoutProps) {
	const [fit, setFit] = useState<DescriptionFit>({
		overflows: false,
		compact: false,
		previewLines: null,
	});
	const headingRef = useRef<HTMLHeadingElement>(null);
	const headingSpaceRef = useRef<HTMLDivElement>(null);
	const regularHeadingRef = useRef<HTMLDivElement>(null);
	const descriptionSpaceRef = useRef<HTMLDivElement>(null);
	const previewRef = useRef<HTMLDivElement>(null);
	const descriptionRef = useRef<HTMLParagraphElement>(null);
	const actionRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const skillSpaceRef = useRef<HTMLDivElement>(null);
	const regularSkillsRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const space = descriptionSpaceRef.current;
		const preview = previewRef.current;
		const text = descriptionRef.current;
		const action = actionRef.current;
		const headingSpace = headingSpaceRef.current;
		const regularHeading = regularHeadingRef.current;
		const skillSpace = skillSpaceRef.current;
		const regularSkills = regularSkillsRef.current;
		if (
			!space ||
			!preview ||
			!text ||
			!action ||
			!headingSpace ||
			!regularHeading ||
			!skillSpace ||
			!regularSkills
		) {
			return;
		}

		const observer = new ResizeObserver(() => {
			const { width, height } = space.getBoundingClientRect();
			if (width === 0) return;

			const previewStyle = window.getComputedStyle(preview);
			const lineHeight = parseFloat(previewStyle.lineHeight);
			const textHeight = text.getBoundingClientRect().height;
			const isFixedHeight = window.getComputedStyle(space).flexGrow === '1';
			const actionHeight = action.getBoundingClientRect().height;
			// The fit decision uses the uncompressed layout, independent of the action or summary.
			const regularSpace =
				height +
				headingSpace.getBoundingClientRect().height -
				regularHeading.getBoundingClientRect().height +
				skillSpace.getBoundingClientRect().height -
				regularSkills.getBoundingClientRect().height;
			const availableHeight = isFixedHeight
				? regularSpace
				: parseFloat(previewStyle.maxHeight);
			// Ignore fractional-pixel rounding at an exact fit.
			const tolerance = 0.02;
			const overflows = textHeight > availableHeight + tolerance;
			const compact = isFixedHeight && overflows && regularSpace < actionHeight + lineHeight;
			const previewLines =
				isFixedHeight && overflows
					? Math.max(0, Math.floor((height - actionHeight + tolerance) / lineHeight))
					: null;

			setFit((previous) => {
				if (
					previous.overflows === overflows &&
					previous.compact === compact &&
					previous.previewLines === previewLines
				) {
					return previous;
				}
				return { overflows, compact, previewLines };
			});
		});

		for (const element of [
			space,
			text,
			action,
			headingSpace,
			regularHeading,
			skillSpace,
			regularSkills,
		]) {
			observer.observe(element);
		}
		return () => observer.disconnect();
	}, []);

	const companyLink = companyUrl ? (
		<a
			href={companyUrl}
			target="_blank"
			rel="noopener noreferrer"
			className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
		>
			{company}
		</a>
	) : null;

	const headingProps = { role, companyContent: companyLink ?? company, metadata };
	const condensedSkills = fit.compact ? compactSkills : null;
	const hiddenMeasurement = 'invisible absolute inset-x-0 top-0';
	const previewStyle =
		fit.previewLines === null
			? undefined
			: ({ '--description-preview-height': `${fit.previewLines}lh` } as CSSProperties);

	return (
		<Dialog>
			<div className="group/experience flex min-h-0 min-w-0 flex-col gap-4 p-5 md:size-full md:gap-3 md:overflow-clip md:px-6">
				<div className="flex min-h-0 flex-1 flex-col gap-1.5">
					<div ref={headingSpaceRef} className="relative shrink-0">
						<div
							ref={regularHeadingRef}
							className={cn(fit.compact && hiddenMeasurement)}
							aria-hidden={fit.compact || undefined}
						>
							<ExperienceCardHeading
								{...headingProps}
								headingRef={fit.compact ? undefined : headingRef}
							/>
						</div>
						{fit.compact && (
							<ExperienceCardHeading
								{...headingProps}
								compact
								headingRef={headingRef}
							/>
						)}
					</div>
					<div
						ref={descriptionSpaceRef}
						className="relative flex min-h-0 flex-col md:flex-1"
					>
						<div
							ref={previewRef}
							className="shrink-0 overflow-clip text-sm/relaxed max-md:max-h-[6lh] md:max-h-(--description-preview-height,100%)"
							style={previewStyle}
							aria-hidden={fit.previewLines === 0 || undefined}
						>
							<p ref={descriptionRef} className={descriptionClassName}>
								{description}
							</p>
						</div>
						<div
							ref={actionRef}
							className={cn(
								'h-12 shrink-0 pt-1 md:h-9',
								!fit.overflows && hiddenMeasurement,
							)}
						>
							{fit.overflows && (
								<DialogTrigger asChild>
									<Button
										ref={triggerRef}
										type="button"
										variant="secondary"
										size="sm"
										className="h-full max-w-full rounded-full whitespace-normal"
									>
										Read full description
									</Button>
								</DialogTrigger>
							)}
						</div>
					</div>
				</div>
				<div ref={skillSpaceRef} className={cn('relative shrink-0', !skills && 'hidden')}>
					<div
						ref={regularSkillsRef}
						className={cn(condensedSkills && hiddenMeasurement)}
					>
						{skills}
					</div>
					{condensedSkills}
				</div>
				<GridItemShowMoreButton
					variant="experience"
					label="View experience"
					className="min-h-11 w-fit shrink-0 rounded-full px-4 md:h-9 md:min-h-0"
				/>
			</div>
			<ExperienceDescriptionDialog
				title={`${role} at ${company}`}
				companyLink={companyLink}
				metadata={metadata}
				description={description}
				skills={fullSkills}
				restoreFocus={() => {
					(triggerRef.current ?? headingRef.current)?.focus({ preventScroll: true });
				}}
			/>
		</Dialog>
	);
}
