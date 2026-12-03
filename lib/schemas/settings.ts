import { z } from '@/lib/zod';
import { formSwitchSchema, optionalTextSchema, optionalWebUrlSchema } from './common';

export const settingsSchema = z.object({
	isEmployed: formSwitchSchema,
	resumeUrl: optionalWebUrlSchema,
	statusMessage: optionalTextSchema(500),
});
