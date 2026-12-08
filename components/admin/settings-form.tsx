'use client';

import type { ReactNode } from 'react';
import { AdminActionForm, type AdminFormAction } from '@/components/admin/admin-action-form';

const SETTINGS_FIELDS = {
	isEmployed: 'Actualmente empleado',
	resumeUrl: 'URL del currículum',
	statusMessage: 'Mensaje de estado',
};

interface SettingsFormProps {
	action: AdminFormAction;
	children: ReactNode;
	buttons: ReactNode;
}

export function SettingsForm({ action, children, buttons }: SettingsFormProps) {
	return (
		<AdminActionForm
			action={action}
			label="Configuración del portfolio"
			buttons={buttons}
			fieldLabels={SETTINGS_FIELDS}
			successMessage="Configuración guardada."
			className="flex max-w-2xl flex-col gap-6"
			fieldsetClassName="flex min-w-0 flex-col gap-6"
		>
			<legend className="sr-only">Configuración del portfolio</legend>
			{children}
		</AdminActionForm>
	);
}
