'use client';

import Image from 'next/image';
import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { GridItemShowMoreButton } from '@/components/public/grid-item-show-more-button';
import { Button } from '@/components/ui/button';
import { safeWebUrl } from '@/lib/security/urls';
import type { Settings } from '@/lib/types';
import { cn } from '@/lib/utils';
import emoji from '@/public/emoji_me.png';
import hoverEmoji from '@/public/emoji_me_hover.png';

interface InfoGridItemContentProps {
	infoAboutMe: Omit<Settings, 'id' | 'updatedAt'>;
}

const INTRODUCTION =
	'I love turning ideas into real products people can use. I care about thoughtful interfaces, solid backend foundations, and the kind of curious, collaborative work that keeps improving the product, the code, and the people building it.';
const EMOJI_SIZES =
	'(min-width: 768px) 224px, (min-width: 400px) 128px, (min-width: 350px) 32vw, 112px';
const EMOJI_CLASS_NAME =
	'pointer-events-none object-contain motion-safe:transition-opacity motion-safe:duration-200 motion-safe:ease-out';
const ACTION_CLASS_NAME =
	'h-11 min-w-11 touch-manipulation rounded-full has-[>svg]:px-2 focus-visible:ring-offset-card motion-reduce:transition-none forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 md:has-[>svg]:px-3';

export function InfoGridItemContent({ infoAboutMe }: InfoGridItemContentProps) {
	const [hoverEmojiLoaded, setHoverEmojiLoaded] = useState(false);
	const [showHoverEmoji, setShowHoverEmoji] = useState(false);
	const isEmployed = infoAboutMe.isEmployed ?? false;
	const statusLabel =
		infoAboutMe.statusMessage?.trim() || (isEmployed ? 'Working' : 'Open to Work');
	const cvUrl = safeWebUrl(infoAboutMe.resumeUrl);

	return (
		<div
			onMouseEnter={() => setShowHoverEmoji(true)}
			className="group/intro grid min-w-0 grid-cols-[clamp(7rem,32vw,8rem)_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-5 md:size-full md:min-h-0 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-[minmax(0,1fr)_auto] md:gap-x-5"
		>
			<div className="relative col-start-1 row-start-1 aspect-square w-full max-w-56 justify-self-center md:aspect-auto md:h-full md:max-h-56">
				<Image
					src={emoji}
					alt="Gonzalo Pozo, Full Stack Developer"
					fill
					sizes={EMOJI_SIZES}
					placeholder="blur"
					preload
					className={cn(
						EMOJI_CLASS_NAME,
						hoverEmojiLoaded && 'pointer-fine:group-hover/intro:opacity-0',
					)}
				/>
				{showHoverEmoji && (
					<Image
						src={hoverEmoji}
						alt=""
						aria-hidden="true"
						fill
						sizes={EMOJI_SIZES}
						onLoad={() => setHoverEmojiLoaded(true)}
						className={cn(
							EMOJI_CLASS_NAME,
							'hidden opacity-0 [@media(hover:hover)_and_(pointer:fine)]:block',
							hoverEmojiLoaded && 'pointer-fine:group-hover/intro:opacity-100',
						)}
					/>
				)}
			</div>

			<div
				className="contents rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:col-start-2 md:row-start-1 md:flex md:max-h-full md:min-w-0 md:flex-col md:gap-3 md:overflow-y-auto md:overscroll-contain"
				role="region"
				aria-label="Introduction"
				tabIndex={0}
			>
				<div className="col-start-2 row-start-1 flex min-w-0 flex-col gap-1">
					<p className="text-xs font-semibold wrap-break-word text-muted-foreground">
						Full Stack Developer
					</p>
					<h3 className="text-2xl/7 font-bold tracking-tight text-balance wrap-break-word">
						Hey, I&apos;m Gonzalo.
					</h3>
				</div>
				<p className="col-span-2 row-start-2 text-sm/5 text-pretty text-muted-foreground md:max-w-md">
					{INTRODUCTION}
				</p>
			</div>

			<div
				className="col-span-2 row-start-3 w-fit max-w-full min-w-0 rounded-2xl bg-secondary text-secondary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:col-span-1 md:col-start-1 md:row-start-2 md:max-h-12 md:justify-self-center md:overflow-y-auto md:overscroll-contain"
				role="region"
				aria-label="Availability"
				tabIndex={0}
			>
				<div
					role="status"
					className="flex items-start gap-2 px-3 py-2 text-xs/4 font-semibold"
				>
					<span
						aria-hidden="true"
						className={cn(
							'mt-1 size-2 shrink-0 rounded-full',
							isEmployed ? 'bg-status-active' : 'bg-primary',
						)}
					/>
					<span className="min-w-0 wrap-anywhere">{statusLabel}</span>
				</div>
			</div>

			<div className="col-span-2 row-start-4 flex min-w-0 flex-wrap gap-2 empty:hidden md:col-span-1 md:col-start-2 md:row-start-2">
				{cvUrl ? (
					<Button asChild variant="secondary" size="sm" className={ACTION_CLASS_NAME}>
						<a href={cvUrl} target="_blank" rel="noopener noreferrer">
							Download CV
							<FileDown data-icon="inline-end" aria-hidden="true" />
						</a>
					</Button>
				) : null}
				<GridItemShowMoreButton
					variant="about"
					buttonSize="sm"
					buttonVariant="inverse"
					icon="arrow-right"
					iconPosition="end"
					label="About Me"
					className={ACTION_CLASS_NAME}
				/>
			</div>
		</div>
	);
}
