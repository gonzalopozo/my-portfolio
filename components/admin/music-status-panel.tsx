'use client';

import { useActionState } from 'react';
import { RefreshCw } from 'lucide-react';
import { refreshMusicStatus } from '@/lib/actions/music-status';
import {
	MUSIC_ISSUE_MESSAGES,
	type MusicDiagnostics,
	type MusicIntegration,
	type MusicIntegrationStatus,
	type MusicOperationStatus,
	type MusicStatus,
} from '@/lib/music-status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/lib/use-hydrated';
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from '@/components/ui/card';

const STATUS_LABELS: Record<MusicStatus, string> = {
	healthy: 'Operativa',
	empty: 'Sin canciones recientes',
	degraded: 'Con incidencias',
	unavailable: 'No disponible',
};

const checkedAtFormatter = new Intl.DateTimeFormat('es-ES', {
	dateStyle: 'medium',
	timeStyle: 'medium',
	timeZone: 'Europe/Madrid',
});
const OPERATION_LABELS: Record<MusicOperationStatus, string> = {
	success: 'Correcto',
	empty: 'Sin resultados',
	skipped: 'Sin consultar',
	failed: 'Error',
};
const INTEGRATION_LABELS: Record<MusicIntegration, string> = {
	pano: 'Recepción de Pano',
	'spotify-search': 'Búsqueda en Spotify',
	'spotify-artwork': 'Portada de Spotify',
	realtime: 'Entrega en directo',
};

function integrationDescription(result: MusicIntegrationStatus, status: MusicStatus): string {
	if (result.status === 'success') return 'La consulta se completó correctamente.';
	if (result.status === 'failed') return 'La consulta no pudo completarse.';
	if (result.status === 'empty') {
		if (result.integration === 'pano') return 'Todavía no se ha recibido ninguna canción.';
		if (result.integration === 'spotify-search')
			return 'No se encontró una coincidencia exacta.';
		return 'No hay una portada disponible para esta canción.';
	}
	if (status === 'unavailable' || status === 'empty') {
		return 'No se consultó porque no hay una canción disponible.';
	}
	return 'Se omitió esta consulta para la canción seleccionada.';
}

export function MusicStatusPanel({ diagnostics }: { diagnostics: MusicDiagnostics }) {
	const hydrated = useHydrated();
	const [result, formAction, pending] = useActionState(refreshMusicStatus, {});
	const error = result.serverError;
	const needsAttention =
		diagnostics.status === 'unavailable' || diagnostics.status === 'degraded';
	const checkedAt = checkedAtFormatter.format(new Date(diagnostics.checkedAt));

	return (
		<section aria-labelledby="music-status-heading" lang="es">
			<Card>
				<CardHeader>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<CardTitle>
							<h2 id="music-status-heading">Estado de las integraciones</h2>
						</CardTitle>
						<Badge variant={needsAttention ? 'destructive' : 'secondary'}>
							{STATUS_LABELS[diagnostics.status]}
						</Badge>
					</div>
					<CardDescription>
						Estado de la tarjeta pública. Pulsa «Actualizar estado» para volver a
						intentar obtener la portada si falta.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-5">
					{diagnostics.status === 'unavailable' && (
						<p>Comprueba la conexión de Pano con el portfolio.</p>
					)}
					{diagnostics.status === 'degraded' && (
						<p>
							La canción sigue disponible en el portfolio con los datos que se
							pudieron obtener.
						</p>
					)}
					<ul className="flex flex-col gap-4">
						{diagnostics.integrations.map((result) => (
							<li key={result.integration} className="flex min-w-0 flex-col gap-2">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="font-medium">
										{INTEGRATION_LABELS[result.integration]}
									</span>
									<Badge
										variant={result.issues.length ? 'destructive' : 'outline'}
									>
										{result.status === 'success' && result.issues.length
											? 'Con avisos'
											: OPERATION_LABELS[result.status]}
									</Badge>
								</div>
								<p className="text-sm text-muted-foreground">
									{integrationDescription(result, diagnostics.status)}
								</p>
								{result.issues.map((issue) => (
									<p key={`${issue.operation}-${issue.code}`} className="text-sm">
										{MUSIC_ISSUE_MESSAGES[issue.code]}
										{issue.httpStatus ? ` (HTTP ${issue.httpStatus})` : ''}
									</p>
								))}
							</li>
						))}
					</ul>
					<dl className="flex flex-col gap-2 text-sm">
						<div>
							<dt className="text-muted-foreground">
								Última recepción de Pano (hora de Madrid)
							</dt>
							<dd>
								{diagnostics.lastReceiptAt ? (
									<time dateTime={diagnostics.lastReceiptAt}>
										{checkedAtFormatter.format(
											new Date(diagnostics.lastReceiptAt),
										)}
									</time>
								) : (
									'Sin recepciones'
								)}
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">
								Última consulta (hora de Madrid)
							</dt>
							<dd>
								<time dateTime={diagnostics.checkedAt}>{checkedAt}</time>
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">
								Referencia para los registros del despliegue
							</dt>
							<dd className="font-mono break-all">{diagnostics.correlationId}</dd>
						</div>
					</dl>
				</CardContent>
				<CardFooter>
					<form
						action={formAction}
						className="flex w-full flex-col items-start gap-3"
						onSubmit={(event) => {
							// Keep the button focused during retries while blocking duplicate submits.
							if (!hydrated || pending) event.preventDefault();
						}}
					>
						<Button
							type="submit"
							variant="outline"
							disabled={!hydrated}
							aria-disabled={pending}
							aria-busy={pending}
							aria-describedby={
								!pending && error ? 'music-refresh-error' : 'music-refresh-status'
							}
							className="min-h-11"
						>
							<RefreshCw aria-hidden="true" data-icon="inline-start" />
							Actualizar estado
						</Button>
						<p
							id="music-refresh-status"
							role="status"
							aria-atomic="true"
							className="text-sm"
						>
							{pending ? 'Actualizando estado…' : result.data?.message}
						</p>
						{!pending && error && (
							<p id="music-refresh-error" role="alert" className="text-sm">
								{error}
							</p>
						)}
					</form>
				</CardFooter>
			</Card>
		</section>
	);
}
