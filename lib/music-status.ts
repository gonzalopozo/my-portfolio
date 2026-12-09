import type { Track } from '@/lib/types';

export type MusicIntegration =
	'listenbrainz-playing-now' | 'listenbrainz-history' | 'cover-art-archive' | 'spotify-artwork';
export type MusicOperationStatus = 'success' | 'empty' | 'skipped' | 'failed';
export type MusicStatus = 'healthy' | 'empty' | 'degraded' | 'unavailable';

export type MusicIssueCode =
	| 'missing-configuration'
	| 'network-error'
	| 'timeout'
	| 'http-error'
	| 'invalid-json'
	| 'invalid-response'
	| 'invalid-url'
	| 'refresh-failed';

export interface MusicIssue {
	integration: MusicIntegration | 'refresh';
	operation: 'configuration' | 'request' | 'parse' | 'validation' | 'refresh';
	code: MusicIssueCode;
	httpStatus?: number;
}

export type MusicResult<T> =
	| { status: 'success'; data: T; issues: MusicIssue[] }
	| { status: 'empty' | 'skipped' | 'failed'; data: null; issues: MusicIssue[] };

export interface MusicIntegrationStatus {
	integration: MusicIntegration;
	status: MusicOperationStatus;
	issues: MusicIssue[];
}

export interface MusicDiagnostics {
	status: MusicStatus;
	checkedAt: string;
	correlationId: string;
	integrations: MusicIntegrationStatus[];
}

export interface MusicSnapshot extends MusicDiagnostics {
	track: Track | null;
}

/** Fixed copy keeps provider responses and exception details out of the dashboard. */
export const MUSIC_ISSUE_MESSAGES: Record<MusicIssueCode, string> = {
	'missing-configuration':
		'Falta configurar LISTENBRAINZ_USERNAME en este entorno. Añade el nombre de usuario y vuelve a desplegar.',
	'network-error': 'No se pudo conectar con el servicio. Vuelve a intentarlo en unos minutos.',
	timeout: 'El servicio tardó demasiado en responder. Vuelve a intentarlo en unos minutos.',
	'http-error':
		'El servicio rechazó la petición. Comprueba su disponibilidad y vuelve a intentarlo.',
	'invalid-json': 'El servicio devolvió una respuesta ilegible. Vuelve a intentarlo más tarde.',
	'invalid-response':
		'La respuesta del servicio no tiene el formato esperado. Revisa la integración si el problema persiste.',
	'invalid-url': 'Se descartó un enlace no válido del servicio. Revisa la integración.',
	'refresh-failed': 'No se pudo actualizar el estado. Vuelve a intentarlo.',
};
