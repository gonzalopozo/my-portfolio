interface ColorSwatch {
	label: string;
	color: string;
	ariaLabel: string;
}

interface ColorVariantPreviewProps {
	swatches: readonly [ColorSwatch, ColorSwatch];
}

export function ColorVariantPreview({ swatches }: ColorVariantPreviewProps) {
	return (
		<div className="grid grid-cols-2 gap-3">
			{swatches.map(({ label, color, ariaLabel }) => (
				<div key={label} className="flex min-w-0 flex-col gap-2">
					<span className="text-xs font-medium text-muted-foreground">{label}</span>
					<div
						role="img"
						aria-label={ariaLabel}
						className="h-9 w-full rounded-md border border-border"
						style={{ backgroundColor: color }}
					/>
				</div>
			))}
		</div>
	);
}
