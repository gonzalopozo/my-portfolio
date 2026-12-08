import { z } from '@/lib/zod';

const { localeError } = z.locales.es();

export function formDataInput<Schema extends z.ZodType>(
	schema: Schema,
	readFields: (formData: FormData) => unknown,
) {
	return z
		.instanceof(FormData, { error: 'No se pudieron leer los datos del formulario.' })
		.transform((formData, context): z.output<Schema> => {
			const result = schema.safeParse(readFields(formData), { error: localeError });
			if (result.success) return result.data;
			for (const { message, path } of result.error.issues) {
				context.addIssue({ code: 'custom', message, path });
			}
			return z.NEVER;
		});
}
