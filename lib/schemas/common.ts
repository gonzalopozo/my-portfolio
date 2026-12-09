import { z } from '@/lib/zod';
import { safeWebUrl } from '@/lib/security/urls';

export const entityIdSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const skillIdsSchema = z
	.array(
		z.union([
			z
				.string()
				.regex(/^[1-9]\d*$/)
				.transform(Number),
			entityIdSchema,
		]),
	)
	.max(200)
	.pipe(z.array(entityIdSchema))
	.transform((ids) => [...new Set(ids)]);

export const formSwitchSchema = z
	.literal('on')
	.optional()
	.transform((value) => value === 'on');

export const optionalTextSchema = (maxLength: number) =>
	z
		.string()
		.trim()
		.max(maxLength)
		.transform((value) => (value === '' ? undefined : value))
		.optional();

export const optionalWebUrlSchema = optionalTextSchema(2048).refine(
	(value) => value === undefined || safeWebUrl(value) !== undefined,
);
export const optionalHttpsUrlSchema = optionalWebUrlSchema.refine(
	(value) => value === undefined || safeWebUrl(value)?.startsWith('https://') === true,
	{ error: 'Usa una URL que empiece por https://.' },
);
