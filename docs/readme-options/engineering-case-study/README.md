<img src="../../../public/gonzalopozo-logo.png" width="160" alt="">

# Gonzalo Pozo Portfolio

A project title saved in the CMS appears on the public portfolio the next
time visitors load the page. That edit illustrates the app's two main paths.
Next.js Server Actions handle authenticated writes, and cached server-side
queries supply the public cards.

[Follow a project edit](#from-dashboard-to-homepage) · [Run locally](#run-locally) · [Browse the source](#source-map)

## From dashboard to homepage

In an isolated Preview with a provisioned administrator, open
`/dashboard/projects`, edit a test project's title, and return to `/` after
saving. The public card shows the saved title.

```mermaid
flowchart TD
    Edit["Save a project title"] --> Authorize["Check admin access and validate input"]
    Authorize --> Write["Commit the Drizzle transaction"]
    Write --> Cache["Invalidate cached project data"]
    Cache --> Read["Render the updated card on the next load"]
```

The `updateProject` Server Action requires a valid Better Auth session and an
allowlisted user ID. It validates the fields with Zod, then saves the project
and any changes to its skill associations in a single Drizzle transaction.
[Project Server Action](../../../lib/actions/projects.ts)

After saving, the action expires the project cache tag and revalidates `/`.
The next homepage request reads current data through `getPublicProjects` and
renders the project in its configured order. [Public project query](../../../lib/queries/projects.ts)

## Live preview

The public homepage displays projects, work experience, and skills alongside
Gonzalo's profile, social links, and optional music activity.

[Open the live portfolio](https://www.gonzalopozo.dev/)

![Public homepage displaying Gonzalo's profile and project cards in the desktop grid](../../images/portfolio-homepage.png)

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

## Source map

The public page and dashboard share a Next.js 16 App Router application.
React 19, TypeScript, Tailwind CSS 4, and shadcn/ui make up the interface.
Drizzle connects to a local libSQL file or hosted Turso. Vercel Blob stores
project preview images and custom skill icons when configured.

| Area                                                     | Where to start                      |
| -------------------------------------------------------- | ----------------------------------- |
| Public portfolio, protected dashboard, and HTTP handlers | [app/](../../../app/)               |
| Portfolio grid, cards, and dashboard UI                  | [components/](../../../components/) |
| Administrator checks, validated writes, and cached reads | [lib/](../../../lib/)               |
| Drizzle schema and committed SQL migrations              | [db/](../../../db/)                 |

## Development and deployment

| Command          | Purpose                                      |
| ---------------- | -------------------------------------------- |
| `pnpm lint`      | Run ESLint.                                  |
| `pnpm typecheck` | Generate Next.js types and check TypeScript. |
| `pnpm test:run`  | Run the Vitest suite once.                   |
| `pnpm build`     | Create the production build.                 |
| `pnpm start`     | Serve the built app locally.                 |

CircleCI runs browser-free validation. On each push, Husky runs
`pnpm test:e2e:local` for isolated production flows and then
`pnpm test:component:browser` for the component gallery. Vercel hosts Preview
and production deployments. [Testing guide](../../operations/testing.md) · [Operations guide](../../operations/README.md)

For environment variables, administrator configuration, and schema workflow,
see the [setup guide](../../../AGENTS-SETUP.md). For optional listening data,
see the [music card guide](../../operations/music-card.md).
