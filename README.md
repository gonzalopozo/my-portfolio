# Gonzalo Pozo Portfolio

I built this portfolio to share my projects and work experience in an interactive
grid, and I keep it current through its dashboard.

**[Visit the live portfolio](https://www.gonzalopozo.dev/)** · Actively maintained

## Index

[Live preview](#live-preview) · [Engineering decisions](#engineering-decisions) ·
[Stack and tools](#stack-and-tools) · [Quickstart](#quickstart) ·
[License](#license)

## Live preview

[![Desktop and mobile views of the portfolio, showing the desktop cards move and the mobile navigation switch sections](./docs/images/portfolio-demo.gif)](./docs/images/portfolio-demo.gif)

Open **Projects** to see what I built and follow a card to its code or live site
when available. **Experience** covers my work history, and **About Me** brings
together my profile, CV, and interests. On a wide screen with a mouse, try
dragging a card to rearrange the grid. [Explore the portfolio](https://www.gonzalopozo.dev/)

## Engineering decisions

One Next.js app serves the public portfolio and its private content management
system (CMS). I use it to edit projects, work experience, skills, social links,
and profile settings. The public page reads the saved content through cached
server queries. [Public page](./app/%28public%29/page.tsx) · [Dashboard routes](./app/%28admin%29/dashboard)

### Keeping SQLite and Vercel Blob consistent

A project preview spans two systems. The SQLite database stores the image URL
and a blur placeholder, while Vercel Blob stores the actual image. An upload can
succeed even if the database update fails. A database write can also commit and
lose its response, leaving the caller unsure whether the new image is already in
use.

I record the upload intent in SQLite before contacting Blob and give each
candidate an immutable URL. After uploading, one transaction checks that the
project still has the expected source and previous image, saves the new
reference and placeholder, and marks the operation as applied. If a newer edit
already won, the candidate is abandoned.

This adds an operation record and a daily recovery job. The record gives
recovery enough context to revisit uncertain uploads and retry failed cleanup.
Before deleting anything, the job checks that the image belongs to the configured
store and project, and that no project still references it. A retired image can
wait for cleanup while the public card continues to use the current one.
[Image operations](./lib/og-image/store.ts) · [Recovery tests](./tests/integration/og-image-recovery.test.ts) · [Recovery guide](./docs/operations/og-image-recovery.md)

```mermaid
flowchart TD
    A["Record intent in SQLite"] --> B["Upload to an immutable Blob URL"]
    B --> C["Try the guarded SQLite commit"]
    C -->|Applied| D["Check the previous image"]
    C -->|Superseded| E["Check the unused candidate"]
    B -->|Upload outcome uncertain| F["Reconcile the operation after a grace period"]
    C -->|Commit outcome uncertain| F
    F --> G["Read the recorded outcome"]
    G -->|Applied| D
    G -->|Abandoned| E
    D --> H["Delete only after checking ownership and references"]
    E --> H
```

### React Grid Layout in Next.js

Visitors should be able to read my projects before JavaScript measures the
browser. I compute responsive card positions for the initial HTML and render
one set of cards. Once React hydrates the page, React Grid Layout enhances
those same cards with rearrangement on wide screens that have a fine pointer.

The layout responds to the way visitors browse. Mobile section controls filter
the visible cards and keep the navigation within thumb reach. Desktop sections
bring matching cards forward in the grid, and the URL records the selected
section so Back and Forward work. Dragged arrangements live in the current page
session.

Keeping the initial layout and the interactive grid in sync takes extra care.
It lets content load in a readable order across widths and keeps keyboard
navigation and reduced-motion behavior available during section changes.
[Grid implementation](./components/public/portfolio-grid.tsx) · [Responsive browser coverage](./e2e/public-responsive.spec.ts)

### The last-track card

My listening history travels through several services, and each can update on
its own schedule. I scrobble Spotify plays to Last.fm and import them into
ListenBrainz. The app reads current playback and recent history from
ListenBrainz, preferring the current track when available. It looks up cover art
through Cover Art Archive and can use Spotify artwork when it has an exact track
link.

The card has its own loading boundary, so the portfolio grid can render while
the music providers respond. Import delays can leave the card showing the last
completed listen. If artwork is unavailable, the song and artist can still
appear. The integration is optional in local development.
[Music query](./lib/queries/music.ts) · [Music card setup](./docs/operations/music-card.md)

```mermaid
flowchart LR
    A["Spotify"] -->|Scrobbles| B["Last.fm"]
    B -->|Imports| C["ListenBrainz"]
    C -->|Current or recent listen| D["Portfolio card"]
    E["Cover Art Archive"] -->|Cover lookup| D
    F["Spotify oEmbed"] -->|Artwork fallback| D
```

### Incremental Static Regeneration

The portfolio needs to reflect new content between deployments while serving
prerendered HTML to visitors. I use Next.js Cache Components for Incremental
Static Regeneration (ISR). The homepage awaits cached project, experience,
profile, and skills queries so the card content is present in the rendered
page. Query cache lifetimes let the data revalidate over time.

This gives repeat visits a cached starting point and makes freshness an explicit
choice. The music card has a shorter cache policy than relatively stable
portfolio data, since a listening feed changes more often.
[Next.js configuration](./next.config.ts) · [ISR with Cache Components](https://nextjs.org/docs/app/guides/incremental-static-regeneration-cache-components)

### Icons and the generated manifest

The editor needs a searchable icon catalog, while the public page renders only
the icons used by its cards. I generate the catalog from ten installed React
Icons packs. The CMS picker uses it to find names by pack, and the public
renderer resolves selected icons on the server.

The catalog adds a generation step before development and builds. Generating it
from the installed packs keeps the picker in sync with dependency updates and
keeps the catalog out of the public client.
[Manifest generator](./scripts/icon-manifest.mts) · [Server icon renderer](./components/public/dynamic-icon.tsx)

### mapcn and the location card

The location card should have something to show while the map renderer loads.
I use a mapcn component backed by MapLibre and start with a static location
preview. The browser loads the live map after the card becomes visible and the
preview has had a chance to paint.

The extra preview asset keeps the card usable when WebGL or map resources are
unavailable. The live map can arrive after the rest of the portfolio.
[Map card](./components/public/map-grid-item-content.tsx) · [mapcn](https://mapcn.vercel.app/)

### Cache Components and invalidation

An editor expects a saved project title to appear on the next visit to the
homepage. The project Server Action checks the Better Auth session and admin
allowlist, validates the fields with Zod, and commits the edit and skill
associations through Drizzle. It then expires the project cache tag and
revalidates the homepage. Each write path owns this follow-up, which lets the
public queries keep their cache lifetimes between edits.
[Project action](./lib/actions/projects.ts) · [Cached project query](./lib/queries/projects.ts)

![CMS preview placeholder. A screenshot of the project editor is pending.](./docs/images/portfolio-cms.png)

### Public and administrative CSP

Public pages benefit from prerendering, while administrative pages can use a
Content Security Policy (CSP) with a fresh script nonce per request. The public
policy is set in Next.js configuration. The admin proxy applies a separate
policy and supplies nonces when that mode is configured. This keeps
request-specific rendering on the administrative side, where pages are served
with private, no-store caching.
[Public headers](./next.config.ts) · [Admin proxy](./proxy.ts)

### Controlled CI/CD and release orchestration

Schema changes and promotion each have their own approval gate. CircleCI
validates commits without browsers, and the local pre-push hook runs Playwright
against the isolated production app, then the component gallery. The release
workflow stages a Vercel candidate and promotes that same deployment after
approval. The owner review adds time and lets the approved build retain its
identity through promotion.
[Testing guide](./docs/operations/testing.md) · [Release runbook](./docs/operations/releases.md)

### Persistent low-quality image placeholders

Project images should have a preview while their full pixels load. Sharp
generates a tiny WebP during image processing, and the database stores its data
URL alongside the image reference. Keeping that extra value per image lets
Next.js render the blur placeholder on each public card without generating it
on each request.
[Image preparation](./lib/og-image/raster.ts) · [Project card](./components/public/project-grid-item-content.tsx)

### Drizzle ORM

The CMS needs typed queries against the same schema the public page reads.
Drizzle models project and skill relations, supports transactional edits, and
tracks schema changes through versioned migrations. Local libSQL and hosted
Turso share that schema, so changes go through the migration workflow.
[Schema and migrations](./db) · [Database setup](./docs/operations/services.md#turso-and-drizzle)

### Vercel Blob

Vercel Blob stores project preview images and normalized custom skill SVGs.
The database keeps the content records and their media URLs. The media workflows
require a configured store, while a local homepage can run with file-backed
libSQL.
[Blob configuration](./docs/operations/services.md#blob-storage)

## Stack and tools

### Runtime and framework

[![Next.js](https://img.shields.io/badge/Next.js-78382B?style=flat&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-78382B?style=flat&logo=react&logoColor=white)](https://react.dev/)
[![React Compiler](https://img.shields.io/badge/React_Compiler-78382B?style=flat&logo=react&logoColor=white)](https://react.dev/learn/react-compiler)
[![TypeScript](https://img.shields.io/badge/TypeScript-78382B?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-78382B?style=flat&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-78382B?style=flat&logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Turbopack](https://img.shields.io/badge/Turbopack-78382B?style=flat)](https://nextjs.org/docs/app/api-reference/turbopack)
[![tsx](https://img.shields.io/badge/tsx-78382B?style=flat)](https://tsx.is/)
[![server-only](https://img.shields.io/badge/server--only-78382B?style=flat)](https://nextjs.org/docs/app/getting-started/server-and-client-components#preventing-environment-poisoning)

### Interface and interaction

[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-684333?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PostCSS](https://img.shields.io/badge/PostCSS-684333?style=flat&logo=postcss&logoColor=white)](https://postcss.org/)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-684333?style=flat&logo=shadcnui&logoColor=white)](https://ui.shadcn.com/)
[![Radix UI](https://img.shields.io/badge/Radix_UI-684333?style=flat&logo=radixui&logoColor=white)](https://www.radix-ui.com/)
[![React Aria](https://img.shields.io/badge/React_Aria-684333?style=flat&logo=react&logoColor=white)](https://react-spectrum.adobe.com/react-aria/)
[![Motion](https://img.shields.io/badge/Motion-684333?style=flat)](https://motion.dev/)
[![React Grid Layout](https://img.shields.io/badge/React_Grid_Layout-684333?style=flat)](https://github.com/react-grid-layout/react-grid-layout)
[![dnd kit](https://img.shields.io/badge/dnd_kit-684333?style=flat)](https://dnd-kit.com/)
[![nuqs](https://img.shields.io/badge/nuqs-684333?style=flat)](https://nuqs.dev/)
[![next-themes](https://img.shields.io/badge/next--themes-684333?style=flat)](https://github.com/pacocoursey/next-themes)
[![NumberFlow](https://img.shields.io/badge/NumberFlow-684333?style=flat)](https://number-flow.barvian.me/)
[![cmdk](https://img.shields.io/badge/cmdk-684333?style=flat)](https://cmdk.paco.me/)
[![Sonner](https://img.shields.io/badge/Sonner-684333?style=flat)](https://sonner.emilkowal.ski/)
[![Lucide](https://img.shields.io/badge/Lucide-684333?style=flat&logo=lucide&logoColor=white)](https://lucide.dev/)
[![React Icons](https://img.shields.io/badge/React_Icons-684333?style=flat)](https://react-icons.github.io/react-icons/)
[![CVA](https://img.shields.io/badge/CVA-684333?style=flat)](https://cva.style/)
[![clsx](https://img.shields.io/badge/clsx-684333?style=flat)](https://github.com/lukeed/clsx)
[![tailwind-merge](https://img.shields.io/badge/tailwind--merge-684333?style=flat)](https://github.com/dcastil/tailwind-merge)
[![tw-animate-css](https://img.shields.io/badge/tw--animate--css-684333?style=flat)](https://github.com/Wombosvideo/tw-animate-css)

### Data and authentication

[![SQLite](https://img.shields.io/badge/SQLite-355951?style=flat&logo=sqlite&logoColor=white)](https://sqlite.org/)
[![libSQL](https://img.shields.io/badge/libSQL-355951?style=flat)](https://github.com/tursodatabase/libsql)
[![Turso](https://img.shields.io/badge/Turso-355951?style=flat&logo=turso&logoColor=white)](https://turso.tech/)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-355951?style=flat&logo=drizzle&logoColor=white)](https://orm.drizzle.team/)
[![Drizzle Kit](https://img.shields.io/badge/Drizzle_Kit-355951?style=flat&logo=drizzle&logoColor=white)](https://orm.drizzle.team/docs/kit-overview)
[![Better Auth](https://img.shields.io/badge/Better_Auth-355951?style=flat&logo=betterauth&logoColor=white)](https://www.better-auth.com/)
[![Zod](https://img.shields.io/badge/Zod-355951?style=flat&logo=zod&logoColor=white)](https://zod.dev/)

### Media and integrations

[![Vercel Blob](https://img.shields.io/badge/Vercel_Blob-6C4225?style=flat&logo=vercel&logoColor=white)](https://vercel.com/docs/vercel-blob)
[![Open Graph](https://img.shields.io/badge/Open_Graph-6C4225?style=flat)](https://ogp.me/)
[![Cheerio](https://img.shields.io/badge/Cheerio-6C4225?style=flat&logo=cheerio&logoColor=white)](https://cheerio.js.org/)
[![Sharp](https://img.shields.io/badge/Sharp-6C4225?style=flat&logo=sharp&logoColor=white)](https://sharp.pixelplumbing.com/)
[![mapcn](https://img.shields.io/badge/mapcn-6C4225?style=flat)](https://mapcn.vercel.app/)
[![MapLibre GL JS](https://img.shields.io/badge/MapLibre_GL_JS-6C4225?style=flat&logo=maplibre&logoColor=white)](https://maplibre.org/maplibre-gl-js/docs/)
[![CARTO](https://img.shields.io/badge/CARTO-6C4225?style=flat)](https://docs.carto.com/faqs/carto-basemaps)
[![OpenStreetMap](https://img.shields.io/badge/OpenStreetMap-6C4225?style=flat&logo=openstreetmap&logoColor=white)](https://www.openstreetmap.org/)
[![Spotify](https://img.shields.io/badge/Spotify-6C4225?style=flat&logo=spotify&logoColor=white)](https://open.spotify.com/)
[![Last.fm](https://img.shields.io/badge/Last.fm-6C4225?style=flat&logo=lastdotfm&logoColor=white)](https://www.last.fm/)
[![ListenBrainz](https://img.shields.io/badge/ListenBrainz-6C4225?style=flat&logo=listenbrainz&logoColor=white)](https://listenbrainz.org/)
[![Cover Art Archive](https://img.shields.io/badge/Cover_Art_Archive-6C4225?style=flat)](https://coverartarchive.org/)

### Testing and quality

[![Vitest](https://img.shields.io/badge/Vitest-4C4763?style=flat&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Vite](https://img.shields.io/badge/Vite-4C4763?style=flat&logo=vite&logoColor=white)](https://vite.dev/)
[![Testing Library](https://img.shields.io/badge/Testing_Library-4C4763?style=flat&logo=testinglibrary&logoColor=white)](https://testing-library.com/)
[![jsdom](https://img.shields.io/badge/jsdom-4C4763?style=flat)](https://github.com/jsdom/jsdom)
[![Playwright](https://img.shields.io/badge/Playwright-4C4763?style=flat)](https://playwright.dev/)
[![axe-core](https://img.shields.io/badge/axe--core-4C4763?style=flat)](https://github.com/dequelabs/axe-core)
[![MSW](https://img.shields.io/badge/MSW-4C4763?style=flat)](https://mswjs.io/)
[![Size Limit](https://img.shields.io/badge/Size_Limit-4C4763?style=flat)](https://github.com/ai/size-limit)
[![ESLint](https://img.shields.io/badge/ESLint-4C4763?style=flat&logo=eslint&logoColor=white)](https://eslint.org/)
[![Jiti](https://img.shields.io/badge/Jiti-4C4763?style=flat)](https://github.com/unjs/jiti)
[![Prettier](https://img.shields.io/badge/Prettier-4C4763?style=flat&logo=prettier&logoColor=white)](https://prettier.io/)
[![EditorConfig](https://img.shields.io/badge/EditorConfig-4C4763?style=flat&logo=editorconfig&logoColor=white)](https://editorconfig.org/)
[![CSpell](https://img.shields.io/badge/CSpell-4C4763?style=flat)](https://cspell.org/)
[![Knip](https://img.shields.io/badge/Knip-4C4763?style=flat)](https://knip.dev/)
[![dependency-cruiser](https://img.shields.io/badge/dependency--cruiser-4C4763?style=flat)](https://github.com/sverweij/dependency-cruiser)
[![React Doctor](https://img.shields.io/badge/React_Doctor-4C4763?style=flat&logo=react&logoColor=white)](https://www.react.doctor/)
[![Husky](https://img.shields.io/badge/Husky-4C4763?style=flat)](https://typicode.github.io/husky/)
[![lint-staged](https://img.shields.io/badge/lint--staged-4C4763?style=flat)](https://github.com/lint-staged/lint-staged)
[![Commitlint](https://img.shields.io/badge/Commitlint-4C4763?style=flat)](https://commitlint.js.org/)
[![Conventional Commits](https://img.shields.io/badge/Conventional_Commits-4C4763?style=flat)](https://www.conventionalcommits.org/)
[![OpenSSL](https://img.shields.io/badge/OpenSSL-4C4763?style=flat&logo=openssl&logoColor=white)](https://www.openssl.org/)

### Delivery and observability

[![Git](https://img.shields.io/badge/Git-36465C?style=flat&logo=git&logoColor=white)](https://git-scm.com/)
[![GitHub](https://img.shields.io/badge/GitHub-36465C?style=flat&logo=github&logoColor=white)](https://github.com/)
[![Dependabot](https://img.shields.io/badge/Dependabot-36465C?style=flat&logo=dependabot&logoColor=white)](https://docs.github.com/en/code-security/dependabot)
[![CircleCI](https://img.shields.io/badge/CircleCI-36465C?style=flat&logo=circleci&logoColor=white)](https://circleci.com/)
[![Docker](https://img.shields.io/badge/Docker-36465C?style=flat&logo=docker&logoColor=white)](https://docs.docker.com/)
[![CodeQL](https://img.shields.io/badge/CodeQL-36465C?style=flat)](https://codeql.github.com/)
[![Zstandard](https://img.shields.io/badge/Zstandard-36465C?style=flat)](https://facebook.github.io/zstd/)
[![Gitleaks](https://img.shields.io/badge/Gitleaks-36465C?style=flat)](https://github.com/gitleaks/gitleaks)
[![Vercel](https://img.shields.io/badge/Vercel-36465C?style=flat&logo=vercel&logoColor=white)](https://vercel.com/)
[![Vercel Cron Jobs](https://img.shields.io/badge/Vercel_Cron_Jobs-36465C?style=flat&logo=vercel&logoColor=white)](https://vercel.com/docs/cron-jobs)
[![Vercel Web Analytics](https://img.shields.io/badge/Vercel_Web_Analytics-36465C?style=flat&logo=vercel&logoColor=white)](https://vercel.com/docs/analytics)
[![Speed Insights](https://img.shields.io/badge/Speed_Insights-36465C?style=flat&logo=vercel&logoColor=white)](https://vercel.com/docs/speed-insights)
[![Skills CLI](https://img.shields.io/badge/Skills_CLI-36465C?style=flat)](https://skills.sh/)

## Quickstart

Use Git, Node.js 24.x, and pnpm 12.18.0. After the setup below, `pnpm dev` starts
the app with a local libSQL database at [localhost:3000](http://localhost:3000/).

```sh
git clone https://github.com/gonzalopozo/my-portfolio.git
cd my-portfolio
pnpm install --frozen-lockfile --ignore-scripts
pnpm hooks:install
cp .env.example .env.local
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Paste the generated value into `BETTER_AUTH_SECRET` in `.env.local`. Keep
`APP_ENV=development`, `TURSO_DATABASE_URL=file:./.ci/development.db`, and the
localhost authentication settings from the template. The music feed and Blob
token can stay empty. The install disables lifecycle scripts, so the Husky step
installs the hooks explicitly.

```sh
pnpm exec tsx --env-file=.env.local scripts/database.mts apply
pnpm dev
```

The development script generates the icon manifest before starting Next.js. The
first run shows the portfolio layout and profile intro. A fresh database starts
with an empty set of projects, experiences, and social links.

To edit content, provision a Better Auth account in the same database, add its
stable user ID to the server-side `ADMIN_USER_IDS` allowlist, and sign in at
`/login` to open `/dashboard`.
[Admin configuration](./AGENTS-SETUP.md#csp-and-administrator-configuration) ·
[Isolated Preview provisioning](./docs/operations/services.md#create-the-preview-administrator)

[Testing and browser setup](./docs/operations/testing.md#developer-setup) ·
[Deployment and operations](./docs/operations/README.md)

## License

Copyright (c) 2026 Gonzalo Pozo. All Rights Reserved.

This project is unlicensed. Except as permitted by applicable law or GitHub’s
terms, copying, modifying, distributing, or using the original project code
requires my prior written permission.
[GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users)
