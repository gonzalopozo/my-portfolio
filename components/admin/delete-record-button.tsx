'use client';

import { Trash } from 'lucide-react';
import { unstable_rethrow } from 'next/navigation';
import { useRef, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ADMIN_ACTION_ERROR, type AdminActionResult } from '@/lib/actions/result';

interface DeleteRecordButtonProps {
	action: (id: number) => Promise<AdminActionResult>;
	id: number;
}

export function DeleteRecordButton({ action, id }: DeleteRecordButtonProps) {
	const [isPending, startTransition] = useTransition();
	const deleting = useRef(false);

	function deleteRecord() {
		if (deleting.current) return;
		deleting.current = true;
		startTransition(async () => {
			const result = await Promise.resolve()
				.then(() => action(id))
				.catch((error: unknown) => {
					unstable_rethrow(error);
					return { serverError: ADMIN_ACTION_ERROR, validationErrors: undefined };
				})
				.finally(() => {
					deleting.current = false;
				});
			if (result.serverError || result.validationErrors) {
				toast.error('No se pudo eliminar el registro', {
					description:
						result.serverError ??
						'Comprueba el registro seleccionado e inténtalo de nuevo.',
				});
			}
		});
	}

	return (
		<Button
			type="button"
			variant="destructive"
			size="sm"
			className="gap-1.5"
			disabled={isPending}
			onClick={deleteRecord}
		>
			<Trash data-icon="inline-start" aria-hidden="true" />
			Eliminar
		</Button>
	);
}
