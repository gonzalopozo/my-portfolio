import 'server-only';

import { randomUUID } from 'node:crypto';
import { unstable_rethrow } from 'next/navigation';
import { reportCaughtFailure } from '@/lib/observability/caught';
import type { z } from '@/lib/zod';
import { ADMIN_ACTION_ERROR, type ActionValidationErrors } from './result';

export function validationFailure(error: z.ZodError): { validationErrors: ActionValidationErrors } {
	const validationErrors: ActionValidationErrors = {};
	for (const { path, message } of error.issues) {
		let node = validationErrors;
		for (const segment of path) {
			const key = String(segment);
			// The message array is reserved at every level of the error tree.
			if (key === '_errors') continue;
			const child = Object.hasOwn(node, key) ? node[key] : undefined;
			if (child && !Array.isArray(child)) {
				node = child;
				continue;
			}
			const next: ActionValidationErrors = {};
			Object.defineProperty(node, key, { value: next, enumerable: true });
			node = next;
		}
		(node._errors ??= []).push(message);
	}
	return { validationErrors };
}

export function unexpectedActionFailure(error: unknown): { serverError: string } {
	unstable_rethrow(error);
	reportCaughtFailure('cms.action', 'unexpected_error', randomUUID());
	return { serverError: ADMIN_ACTION_ERROR };
}
