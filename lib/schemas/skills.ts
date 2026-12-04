import { z } from '@/lib/zod';
import { formSwitchSchema, optionalTextSchema, optionalWebUrlSchema } from './common';

export const DEFAULT_SKILL_COLOR = '#66696d';

const hexColor = z
	.string()
	.regex(/^#[0-9a-f]{6}$/i)
	.transform((color) => color.toLowerCase());

export const skillSchema = z
	.object({
		name: z.string().trim().min(1).max(100),
		type: z.enum([
			'fullstack',
			'frontend',
			'backend',
			'database',
			'devops',
			'practices',
			'tools',
			'other',
		]),
		icon: optionalTextSchema(160),
		useCustomIcon: formSwitchSchema,
		url: optionalWebUrlSchema,
		useColor: formSwitchSchema,
		customColor: optionalTextSchema(7).pipe(hexColor.optional()),
	})
	.refine((skill) => !skill.useColor || skill.customColor !== undefined, {
		path: ['customColor'],
		message: 'Selecciona un color válido.',
	});
