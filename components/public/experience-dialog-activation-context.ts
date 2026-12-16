import { createContext } from 'react';
export type ExperienceDialogActivation = {
	button: HTMLButtonElement;
	intent: 'description' | 'skills';
};

export const ExperienceDialogActivationContext = createContext<
	((activation: ExperienceDialogActivation) => void) | null
>(null);
