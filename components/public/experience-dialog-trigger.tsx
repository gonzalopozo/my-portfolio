'use client';

import { useContext, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { DialogTrigger } from '@/components/ui/dialog';
import {
	ExperienceDialogActivationContext,
	type ExperienceDialogActivation,
} from '@/components/public/experience-dialog-activation-context';

type ExperienceDialogTriggerProps = Pick<
	ComponentProps<typeof Button>,
	'aria-label' | 'children' | 'className' | 'variant'
> & { intent: ExperienceDialogActivation['intent'] };

export function ExperienceDialogTrigger({ intent, ...props }: ExperienceDialogTriggerProps) {
	const registerActivation = useContext(ExperienceDialogActivationContext);

	return (
		<DialogTrigger asChild>
			<Button
				{...props}
				type="button"
				size="sm"
				onClick={(event) => registerActivation?.({ button: event.currentTarget, intent })}
			/>
		</DialogTrigger>
	);
}

export function ExperienceSkillsTrigger({
	hiddenCount,
	experienceTitle,
}: {
	hiddenCount: number;
	experienceTitle: string;
}) {
	const label = `+${hiddenCount} more`;

	return (
		<ExperienceDialogTrigger
			intent="skills"
			variant="outline"
			aria-label={`${label} ${hiddenCount === 1 ? 'skill' : 'skills'} for ${experienceTitle}`}
			className="h-6 min-w-11 rounded-full border-primary px-2 text-xs text-primary shadow-none transition-colors hover:text-primary motion-reduce:transition-none max-md:min-h-11 any-pointer-coarse:min-h-11"
		>
			{label}
		</ExperienceDialogTrigger>
	);
}
