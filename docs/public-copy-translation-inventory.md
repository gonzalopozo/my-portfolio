# Public portfolio translation inventory

This records the Spanish copy replaced with English in the public portfolio.
All line numbers are from the pre-change commit
`3f8d6dd63c83c67135fa20f80bbdb9b374e39263`. Repeated strings list every
location, including Playwright expectations that depended on the old wording.

## Project cards

Original file: `components/public/project-grid-item-content.tsx`.

- Line 34, active status badge: `Activo` → `Active`.
- Line 35, archived status badge: `Archivado` → `Archived`.
- Line 36, in-progress status badge: `En progreso` → `In progress`.
- Lines 169 and 246, date label in both variants: `Actualizado en:` →
  `Updated on:`.
- Lines 189 and 257, repository link accessible name in both variants:
  `Ver repositorio` → `View repository`. Also used in
  `playwright/components/project-card.spec.ts` at lines 15 and 55.
- Lines 194 and 262, live project link accessible name in both variants:
  `Abrir proyecto` → `Open project`. Also used in
  `playwright/components/project-card.spec.ts` at lines 16 and 56.

Formatting change: the summary and full date formatters on lines 46 and 47
changed from `es-ES` to `en-GB`. The full numeric date remains day first, and
the time zone behavior is unchanged.

## Map

Original file: `components/public/map-marker-content.tsx`.

- Line 51, tooltip copy with no current public caller:
  `Arroyomolinos, donde realmente crecí` → `Arroyomolinos, where I grew up`.
- Line 76, story close button accessible name: `Cerrar historia de Arroyomolinos`
  → `Close the Arroyomolinos story`. Also used in
  `playwright/components/map-card.spec.ts` at line 16.
- Line 85, story photo alternative text: `Vista de Arroyomolinos, Madrid` →
  `View of Arroyomolinos, Madrid`.

## Card button defaults

Original file: `components/public/grid-item-show-more-button.tsx`.
The current public callers supply their own English labels.

- Line 21, About Me button: `¡Conoce más de mí!` → `Learn more about me`.
- Line 22, experience button: `¡Descubre mi experiencia!` →
  `Explore my experience`.
- Line 23, projects button: `¡Descubre mis proyectos!` → `Explore my projects`.
