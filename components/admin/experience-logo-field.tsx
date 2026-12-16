import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ExperienceLogoField({
	source,
	hostedLogo,
	importedFrom,
}: {
	source?: string | null;
	hostedLogo?: string | null;
	importedFrom?: string | null;
}) {
	return (
		<div className="flex items-start gap-4">
			{hostedLogo && (
				<Image
					src={hostedLogo}
					alt=""
					width={56}
					height={56}
					className="size-14 shrink-0 rounded-2xl border bg-neutral-50 object-contain p-1.5"
				/>
			)}
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<Label htmlFor="companyLogo">URL del logo de la empresa</Label>
				<Input
					key={source ?? ''}
					type="text"
					inputMode="url"
					name="companyLogo"
					id="companyLogo"
					placeholder="https://empresa.com/logo.png"
					defaultValue={source ?? ''}
					aria-describedby="company-logo-help"
				/>
				<p id="company-logo-help" className="text-xs text-muted-foreground">
					Introduce la URL HTTPS directa de una imagen. Se guardará una copia optimizada
					al guardar la experiencia. PNG, JPG, WebP, GIF o AVIF. Máximo 5 MB.
				</p>
				{hostedLogo && source !== importedFrom && (
					<p className="text-sm text-muted-foreground">
						Se mantiene el logo anterior hasta que se pueda importar el nuevo.
					</p>
				)}
				{(source || hostedLogo) && (
					<div className="flex flex-wrap gap-2">
						{source && (
							<Button
								type="submit"
								name="logoAction"
								value="refresh"
								variant="outline"
								size="sm"
							>
								Actualizar logo
							</Button>
						)}
						<Button
							type="submit"
							name="logoAction"
							value="remove"
							variant="outline"
							size="sm"
						>
							Eliminar logo
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}
