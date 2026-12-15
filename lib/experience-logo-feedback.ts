const dashboard = '/dashboard/experiences';

export type ExperienceLogoOutcome =
	'unchanged' | 'imported' | 'superseded' | 'failed' | 'failed-with-logo';

const warnings = {
	create: 'La experiencia se ha guardado, pero no se ha podido importar el logo de la empresa.',
	update: 'La experiencia se ha actualizado, pero no se ha podido importar el logo de la empresa.',
	'update-retained':
		'La experiencia se ha actualizado, pero no se ha podido importar el nuevo logo. Se mantiene el anterior.',
	retry: 'No se ha podido importar el logo de la empresa.',
	'retry-retained': 'No se ha podido importar el nuevo logo. Se mantiene el anterior.',
};

export function experienceDashboardRedirect(
	id: number,
	operation: 'create' | 'update' | 'retry',
	outcome: ExperienceLogoOutcome,
) {
	if (outcome === 'failed') return `${dashboard}?logoWarning=${operation}&experience=${id}`;
	if (outcome === 'failed-with-logo' && operation !== 'create') {
		return `${dashboard}?logoWarning=${operation}-retained&experience=${id}`;
	}
	return dashboard;
}

export function parseExperienceLogoWarning(params: Record<string, string | string[] | undefined>) {
	const { logoWarning, experience } = params;
	if (
		typeof logoWarning !== 'string' ||
		!Object.hasOwn(warnings, logoWarning) ||
		typeof experience !== 'string' ||
		!/^[1-9]\d{0,15}$/.test(experience) ||
		!Number.isSafeInteger(Number(experience))
	) {
		return undefined;
	}
	return {
		id: Number(experience),
		message: warnings[logoWarning as keyof typeof warnings],
	};
}
