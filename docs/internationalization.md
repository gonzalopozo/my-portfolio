# Public portfolio internationalization

- [ ] **TODO: Implement `next-intl` for the public portfolio.** Keep English
      (`en`) as the default and add Spanish (`es`) and Italian (`it`).
      Start the implementation on a fresh `gonzalopozo/next-intl-tool` branch
      from `main` when this work is scheduled.

The public portfolio currently uses English copy defined in the app. The
[public copy inventory](./public-copy-translation-inventory.md) preserves the
former Spanish wording as a reference for the future Spanish catalog.

## What next-intl provides

`next-intl` renders translations from catalogs we supply. It handles plurals,
variable substitution, locale-aware dates and numbers, and optional language
routing. App Router support includes `getTranslations` for async Server
Components and hooks such as `useTranslations`. Interactive Client Components
can receive translated labels from the server or get the messages they need from
`NextIntlClientProvider`. See the [App Router setup][app-router] and
[Server and Client Components guide][components].

The reviewed `next-intl` 4.15.1 [package metadata][package] declares support for
Next.js 16 and React 19. The project is on Next.js 16.4.6 and React 19.3.1, with
Cache Components and partial prefetching enabled. This is a documented fit. The
integration with this app still needs a production build and browser coverage.

## Work to cover in the future feature

- Add English, Spanish, and Italian message catalogs for public copy, including
  accessible names and metadata. Translate the visible section labels while
  preserving existing `?section=` values and shared links.
- Decide the public URL strategy, including how the existing `/` URL serves
  English. Use the validated locale in the document language, translated page
  titles, canonical URLs, and language alternates. Keep the public and admin
  roots separate and compose any locale handling with the existing proxy so
  admin authentication redirects, CSP, and API routes keep their behavior.
  See the [routing setup][routing] and [proxy guide][proxy].
- For locale routes, use `next/root-params` with `generateStaticParams` so
  Next.js can prerender each language. Keep request-specific inputs out of
  shared cache scopes. When cached output varies by language, pass the locale
  explicitly and verify that CMS edits invalidate the affected variants. See
  the [maintainer's Cache Components guidance][root-params].
- Define how to store, edit, and fall back for translated Turso content such as
  project descriptions, experience descriptions, and the custom status message.
  The current CMS stores one version of each field. Catalogs can translate UI
  labels, but those stored values need their own translation workflow.
- Check language switching, existing section links, public prerendering,
  accessibility, and layout at narrow widths. Cover missing messages and
  missing content translations as separate cases.

[app-router]: https://next-intl.dev/docs/getting-started/app-router
[components]: https://next-intl.dev/docs/environments/server-client-components
[package]: https://github.com/amannn/next-intl/blob/v4.15.1/packages/next-intl/package.json
[routing]: https://next-intl.dev/docs/routing/setup
[proxy]: https://next-intl.dev/docs/routing/middleware
[root-params]: https://next-intl.dev/blog/nextjs-root-params
