import { z } from '@/lib/zod';

export const projectImageBackfillQuery = z.strictObject({
	afterId: z
		.string()
		.regex(/^(?:0|[1-9][0-9]{0,15})$/)
		.transform(Number)
		.pipe(z.int().nonnegative())
		.optional()
		.transform((value) => value ?? 0),
	mode: z.enum(['dry-run', 'apply']).default('dry-run'),
	regenerate: z
		.enum(['true', 'false'])
		.default('false')
		.transform((value) => value === 'true'),
});

export type ProjectImageBackfillQuery = z.infer<typeof projectImageBackfillQuery>;

export const backfillImageFailure = z.enum([
	'unowned',
	'missing',
	'invalid-image',
	'image-too-complex',
	'too-large',
	'timeout',
	'placeholder-failed',
	'storage-failed',
	'write-failed',
]);

const backfillRecord = z.discriminatedUnion('status', [
	z.object({ id: z.int().positive(), status: z.literal('ready') }),
	z.object({ id: z.int().positive(), status: z.literal('updated') }),
	z.object({
		id: z.int().positive(),
		status: z.literal('skipped'),
		reason: z.enum(['existing', 'changed']),
	}),
	z.object({ id: z.int().positive(), status: z.literal('failed'), reason: backfillImageFailure }),
]);

export const projectImageBackfillResult = z.object({
	nextAfterId: z.int().positive().nullable(),
	records: z.array(backfillRecord).max(5),
});

export type ProjectImageBackfillResult = z.infer<typeof projectImageBackfillResult>;
