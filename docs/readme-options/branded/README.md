<p align="center">
  <img src="../../../public/gonzalopozo-logo.png" width="280" alt="">
</p>

<h1 align="center">Gonzalo Pozo Portfolio</h1>

<p align="center">
  A developer portfolio with a built-in dashboard for keeping projects, work experience, and profile details current.
</p>

<p align="center">
  <a href="https://www.gonzalopozo.dev/"><strong>Live portfolio</strong></a>
  · <a href="#run-locally">Run locally</a>
  · <a href="#how-it-works">How it works</a>
</p>

![Desktop portfolio showing Gonzalo's profile alongside project, map, and music cards](../../images/portfolio-homepage.png)

## Explore the portfolio

Browse projects and work history in a responsive card grid. Project cards show
the tools behind each build and link to its live site or repository when
configured. The homepage also brings together Gonzalo's profile, CV, social
links, and an optional ListenBrainz card. A theme switcher lets visitors
choose between light and dark views.

## Manage the content

The protected dashboard brings projects, experience, skills, social links,
and profile settings into one place. Editors can change a project description
or reorder project and social cards, then see the update on the homepage.
Project URLs can supply Open Graph previews, and skill entries support custom
SVG icons.

## Run locally

Use Git, Node.js 24.x, and pnpm 12.18.0. The homepage can run with a local
libSQL database and the environment template.

### 1. Install

```sh
git clone https://github.com/gonzalopozo/my-portfolio.git
cd my-portfolio
pnpm install --frozen-lockfile --ignore-scripts
pnpm icons:manifest
pnpm hooks:install
```

The icon manifest supports editor imports. Install Husky explicitly in each
clone or worktree because package lifecycle scripts are disabled.

### 2. Configure

```sh
cp .env.example .env.local
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Paste the generated value into `BETTER_AUTH_SECRET` in `.env.local`. Keep
`APP_ENV=development`, `TURSO_DATABASE_URL=file:./.ci/development.db`, and the
localhost authentication settings from the template. The music username and
Blob token can stay empty for the first run.

### 3. Start

```sh
pnpm exec tsx --env-file=.env.local scripts/database.mts apply
pnpm dev
```

Open the public homepage at [localhost:3000](http://localhost:3000/).

> [!NOTE]
> The first migration run creates an empty portfolio database. To edit content,
> use a Better Auth account provisioned in the same database and add its stable
> user ID to the server-only `ADMIN_USER_IDS` list. Sign in at `/login` to open
> the dashboard. [Preview account setup](../../operations/services.md#create-the-preview-administrator)

## How it works

One Next.js app serves both the public portfolio and the CMS. The dashboard uses
Better Auth for sign-in and Zod for input validation. When an editor saves a
change, a Server Action writes it through Drizzle and refreshes the affected
homepage data.

| Layer                  | Technology                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| App and interface      | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, and shadcn/ui |
| Data and media         | Drizzle ORM, local libSQL or hosted Turso, and Vercel Blob                 |
| Hosting and validation | Vercel for hosting, CircleCI for browser-free validation                   |

## Development

Use `pnpm test:run` for the one-shot Vitest suite. Run `pnpm build` and
`pnpm start` to serve a production build locally. Before a push, Husky runs
the isolated production Playwright suite followed by the browser component
suite. [Test commands and browser prerequisites](../../operations/testing.md#developer-setup)

- Environment variables, administrator access, and schema changes. [Setup guide](../../../AGENTS-SETUP.md)
- Vercel, CircleCI, and database release procedures. [Operations guide](../../operations/README.md)
- Connect a ListenBrainz profile to show listening activity. [Music card guide](../../operations/music-card.md)
