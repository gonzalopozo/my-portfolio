'use client';

import {
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useTransition,
	type ReactNode,
	type SubmitEventHandler,
	type SyntheticEvent,
} from 'react';
import { toast } from 'sonner';
import type { ActionValidationErrors, AdminActionResult } from '@/lib/actions/result';
import { useHydrated } from '@/lib/use-hydrated';

export type AdminFormAction = (input: FormData) => Promise<AdminActionResult>;

interface AdminActionFormProps {
	action: AdminFormAction;
	fieldLabels: Record<string, string>;
	children: ReactNode;
	buttons: ReactNode;
	className?: string;
	fieldsetClassName?: string;
	label?: string;
	successMessage?: string;
}

function validationMessages(errors: ActionValidationErrors | string[] | undefined): string[] {
	if (!errors) return [];
	if (Array.isArray(errors)) return errors;
	return Object.values(errors).flatMap(validationMessages);
}

function descriptionIds(control: HTMLElement) {
	return (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
}

type NativeField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isInvalidNativeField(control: Element): control is NativeField {
	return (
		(control instanceof HTMLInputElement ||
			control instanceof HTMLSelectElement ||
			control instanceof HTMLTextAreaElement) &&
		control.willValidate &&
		!control.validity.valid
	);
}

function nativeValidationMessage(control: NativeField): string {
	if (control.validity.customError) return control.validationMessage;
	if (control.validity.valueMissing) {
		return control instanceof HTMLInputElement && control.type === 'file'
			? 'Selecciona un archivo SVG (.svg).'
			: 'Completa este campo.';
	}
	if (control instanceof HTMLInputElement) {
		if (control.type === 'url') return 'Introduce una URL válida.';
		if (control.type === 'date') return 'Introduce una fecha válida.';
	}
	return 'Introduce un valor válido.';
}

export function AdminActionForm({
	action,
	fieldLabels,
	children,
	buttons,
	className,
	fieldsetClassName,
	label,
	successMessage,
}: AdminActionFormProps) {
	const hydrated = useHydrated();
	const formRef = useRef<HTMLFormElement>(null);
	const submitting = useRef(false);
	const formId = useId();
	const [result, setResult] = useState<AdminActionResult>();
	const [isPending, startTransition] = useTransition();
	const errors = result?.validationErrors;
	const saved = result && !errors && !result.serverError;
	const issues = useMemo(
		() =>
			Object.entries(errors ?? {}).flatMap(([field, value]) => {
				const messages = [...new Set(validationMessages(value))];
				const label = Object.hasOwn(fieldLabels, field) ? fieldLabels[field] : undefined;
				return messages.length > 0 ? [{ field, label, messages }] : [];
			}),
		[errors, fieldLabels],
	);

	useEffect(() => {
		return () => {
			toast.dismiss(formId);
		};
	}, [formId]);

	useEffect(() => {
		if (result?.serverError) {
			toast.error(result.serverError, { id: formId, closeButton: true, duration: Infinity });
		}
	}, [formId, result]);

	useEffect(() => {
		const form = formRef.current;
		if (!form || !issues.length) return;
		const controls = Array.from(
			form.querySelectorAll<HTMLElement>(
				'[data-action-field], [id], [name]:not([type=hidden])',
			),
		);
		const cleanups: (() => void)[] = [];
		for (const { field, label } of issues) {
			if (!label) continue;
			const control = controls.find(
				(element) =>
					element.dataset.actionField === field ||
					(element.getAttribute('type') !== 'hidden' &&
						(element.id === field || element.getAttribute('name') === field)),
			);
			if (!control) continue;

			const messageId = `${formId}-${field}`;
			const originalInvalid = control.getAttribute('aria-invalid');
			control.setAttribute('aria-invalid', 'true');
			control.setAttribute(
				'aria-describedby',
				[...descriptionIds(control), messageId].join(' '),
			);

			cleanups.push(() => {
				const ids = descriptionIds(control);
				// A control can replace its own validation attributes while the alert is visible.
				if (!ids.includes(messageId)) return;
				const remainingIds = ids.filter((id) => id !== messageId);
				if (remainingIds.length)
					control.setAttribute('aria-describedby', remainingIds.join(' '));
				else control.removeAttribute('aria-describedby');

				if (control.getAttribute('aria-invalid') !== 'true') return;
				if (control instanceof HTMLInputElement && control.validity.customError) return;
				if (originalInvalid === null) control.removeAttribute('aria-invalid');
				else control.setAttribute('aria-invalid', originalInvalid);
			});
		}
		return () => cleanups.forEach((cleanup) => cleanup());
	}, [formId, issues]);

	function showNativeErrors(event: SyntheticEvent<HTMLFormElement>) {
		event.preventDefault();
		const invalidFields = Array.from(event.currentTarget.elements).filter(isInvalidNativeField);
		const firstInvalid = invalidFields[0];
		// Native validation dispatches one event per invalid control.
		if (!firstInvalid || firstInvalid !== event.nativeEvent.target) return;
		const validationErrors = Object.fromEntries(
			invalidFields.map((control) => [
				control.name || control.id,
				{ _errors: [nativeValidationMessage(control)] },
			]),
		);
		toast.dismiss(formId);
		setResult({ validationErrors });
		firstInvalid.focus();
	}

	const submit: SubmitEventHandler<HTMLFormElement> = (event) => {
		event.preventDefault();
		if (!hydrated || submitting.current) return;
		const formData = new FormData(event.currentTarget, event.nativeEvent.submitter);
		submitting.current = true;
		toast.dismiss(formId);
		setResult(undefined);

		startTransition(() =>
			Promise.resolve()
				.then(() => action(formData))
				.then(setResult)
				.finally(() => {
					submitting.current = false;
				}),
		);
	};

	return (
		<form
			ref={formRef}
			onSubmit={submit}
			onInvalidCapture={showNativeErrors}
			aria-label={label}
			aria-busy={isPending}
			className={className}
		>
			<fieldset disabled={!hydrated || isPending} className={fieldsetClassName}>
				{children}
				{issues.length > 0 && (
					<div role="alert" lang="es" className="text-sm text-destructive">
						<ul className="flex list-disc flex-col gap-1 ps-4">
							{issues.map(({ field, label, messages }) => (
								<li key={field} id={`${formId}-${field}`}>
									{messages.map((message) => (
										<span key={message} className="block">
											{label ? `${label}. ${message}` : message}
										</span>
									))}
								</li>
							))}
						</ul>
					</div>
				)}
				{buttons}
			</fieldset>
			{successMessage && saved && !isPending && (
				<p role="status" className="text-sm text-muted-foreground">
					{successMessage}
				</p>
			)}
		</form>
	);
}
