import type { Track } from '@/lib/types';

export type MusicIntegration = 'pano' | 'spotify-search' | 'spotify-artwork' | 'realtime';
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
	| 'browser-unavailable'
	| 'browser-launch-failed'
	| 'browser-page-failed'
	| 'browser-service-worker-bypass-failed'
	| 'browser-request-interception-failed'
	| 'browser-navigation-failed'
	| 'browser-extraction-failed'
	| 'browser-cleanup-failed'
	| 'database-error'
	| 'delivery-failed'
	| 'refresh-failed';

export interface MusicIssue {
	integration: MusicIntegration | 'refresh';
	operation:
		| 'configuration'
		| 'request'
		| 'parse'
		| 'validation'
		| 'dependency'
		| 'launch'
		| 'page'
		| 'service-worker-bypass'
		| 'request-interception'
		| 'navigation'
		| 'extraction'
		| 'cleanup'
		| 'persistence'
		| 'publish'
		| 'subscribe'
		| 'refresh';
	code: MusicIssueCode;
	httpStatus?: number;
	browserErrorName?:
		| 'Error'
		| 'ProtocolError'
		| 'TargetCloseError'
		| 'TimeoutError'
		| 'TypeError'
		| 'UnsupportedOperation';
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
	lastReceiptAt: string | null;
}

export interface MusicSnapshot extends MusicDiagnostics {
	track: Track | null;
}

/** Fixed copy keeps provider responses and exception details out of the dashboard. */
export const MUSIC_ISSUE_MESSAGES: Record<MusicIssueCode, string> = {
	'missing-configuration': 'Falta configurar la integración en este entorno.',
	'network-error': 'No se pudo conectar con el servicio. Vuelve a intentarlo en unos minutos.',
	timeout: 'El servicio tardó demasiado en responder. Vuelve a intentarlo en unos minutos.',
	'http-error':
		'El servicio rechazó la petición. Comprueba su disponibilidad y vuelve a intentarlo.',
	'invalid-json': 'El servicio devolvió una respuesta ilegible. Vuelve a intentarlo más tarde.',
	'invalid-response':
		'La respuesta del servicio no tiene el formato esperado. Revisa la integración si el problema persiste.',
	'invalid-url': 'Se descartó un enlace no válido del servicio. Revisa la integración.',
	'browser-unavailable': 'El navegador para buscar en Spotify no está disponible.',
	'browser-launch-failed': 'No se pudo iniciar el navegador para buscar en Spotify.',
	'browser-page-failed': 'No se pudo abrir la página de búsqueda en el navegador.',
	'browser-service-worker-bypass-failed':
		'No se pudo omitir el trabajador de servicio en la página de búsqueda.',
	'browser-request-interception-failed':
		'No se pudo configurar la interceptación de peticiones del navegador.',
	'browser-navigation-failed': 'No se pudo cargar la página de búsqueda de Spotify.',
	'browser-extraction-failed': 'No se pudieron leer los resultados de búsqueda de Spotify.',
	'browser-cleanup-failed': 'No se pudo cerrar el navegador de búsqueda.',
	'database-error': 'No se pudo acceder al estado guardado de la música.',
	'delivery-failed': 'No se pudo avisar a las páginas abiertas. La canción sigue guardada.',
	'refresh-failed': 'No se pudo actualizar el estado. Vuelve a intentarlo.',
};
