export const ADMIN_ACTION_ERROR = 'No se pudo completar la operación. Inténtalo de nuevo.';

export interface ActionValidationErrors {
	_errors?: string[];
	[segment: string]: ActionValidationErrors | string[] | undefined;
}

export type AdminActionResult<Data = unknown> =
	| { data?: never; serverError?: never; validationErrors?: never }
	| { data: Data; serverError?: never; validationErrors?: never }
	| { data?: never; serverError: string; validationErrors?: never }
	| { data?: never; serverError?: never; validationErrors: ActionValidationErrors };
