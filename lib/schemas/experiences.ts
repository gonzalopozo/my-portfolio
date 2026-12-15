import { z } from '@/lib/zod';
import {
	optionalHttpsUrlSchema,
	optionalTextSchema,
	optionalWebUrlSchema,
	skillIdsSchema,
} from './common';

const optionalDate = optionalTextSchema(10).pipe(
	z.iso
		.date()
		.transform((value) => new Date(value))
		.optional(),
);

// The date comparison can run after valid dates are parsed, even if another field fails.
const parsedExperienceDates = z.object({
	startDate: z.date().optional(),
	endDate: z.date().optional(),
});

export const experienceSchema = z
	.object({
		role: z.string().trim().min(1).max(200),
		company: z.string().trim().min(1).max(200),
		companyUrl: optionalWebUrlSchema,
		companyLogo: optionalHttpsUrlSchema,
		logoAction: z.enum(['refresh', 'remove']).optional(),
		description: z.string().trim().min(1).max(10000),
		startDate: optionalDate,
		endDate: optionalDate,
		location: optionalTextSchema(200),
		skillIds: skillIdsSchema,
	})
	.refine((data) => !data.startDate || !data.endDate || data.endDate >= data.startDate, {
		path: ['endDate'],
		message: 'Debe ser igual o posterior a la fecha de inicio.',
		when: ({ value }) => parsedExperienceDates.safeParse(value).success,
	});
