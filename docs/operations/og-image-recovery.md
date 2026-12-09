# OG image recovery

Apply the additive `0007_project_image_operations` migration through the existing
approved migration workflow before deploying this feature. No database push or
production migration is performed by implementation work.

Set a separate random `CRON_SECRET` in each Vercel environment. The daily
`/api/cron/og-images` job runs at `03:00 UTC` (the provider may delay its start).
It requires `Authorization: Bearer <CRON_SECRET>`, never an admin session. Do not
put this secret in URLs or logs. Vercel schedules production invocations; Preview
recovery can be invoked with its own secret and isolated database/store.

Uploads receive immutable UUID-derived paths and durable intent records before
storage is contacted. Project persistence and operation state commit together.
A lost database response never authorizes deleting a candidate. The worker fences
pending operations after 24 hours, then deletes only unreferenced, owned blobs.
Cleanup intent also commits alongside project deletion or reference removal.
Old managed image paths remain valid; historical orphans are not enumerated.

The worker processes at most 100 records or 45 seconds per invocation. Leases
expire after 60 seconds, missing objects count as successful cleanup, and failed
tasks retry daily without a cutoff. Records are retained, including completed
outcomes. The `retry_count` column counts claimed cleanup attempts, including
successful attempts; it also advances when an attempt times out before failure
metadata can be saved. Monitor `project_image.reconciliation` summaries and
`repeated-cleanup-failure` events after seven failures. A reference shown to the
administrator identifies its operation record when an operation exists. Inspect
recovery rows through trusted database tooling; do not copy URLs into logs.
Never manually reattach a retired image URL: refresh creates a new immutable URL.

Validate rollout by observing an authenticated cron invocation and a subsequent
daily execution against the intended store. A failed invocation keeps tasks for
retry. Do not mark operational acceptance complete without that evidence.

## Blur preview rollout

Migration `0008_project_image_blur` adds nullable `TEXT`
`projects.og_image_blur_data_url` and a trigger that clears a stale preview when
an older deployment changes the image URL. The current writer saves the new URL
and its preview in one transaction. A rollback to a compatible older deployment
can leave new or changed images without previews. Rerun the backfill after
restoring the current writer.

1. Apply the migration to the target database before deploying code that reads
   the column. Verify the migration against that environment.
2. Deploy the application to that environment. Confirm the authenticated
   operator endpoint is routed to the application using the intended database
   and Blob store.
3. Run the backfill in dry-run mode. Review the project IDs and classified
   outcomes, then run with `--apply`. Use `--apply --regenerate` when you intend
   to replace already valid previews. Without `--apply`, regeneration is a
   dry run too.
4. Review the totals and rerun after resolving failures. Verify a fresh request
   to the portfolio shows the embedded blur preview on a supported image with
   throttling. Record the result for each environment.

### Local development

Use a migration-managed local database and private `.env.local` with its file
`TURSO_DATABASE_URL` and a local-only `CRON_SECRET`. Run the migration and start
the app with `pnpm dev`, then use a second terminal for the backfill. For an
existing database without a migration ledger, use the exact-schema baseline
workflow before applying the migration. [Turso and Drizzle operations](./services.md#turso-and-drizzle)

```sh
pnpm exec tsx --env-file=.env.local scripts/database.mts apply
pnpm exec tsx --env-file=.env.local scripts/backfill-project-image-blur.mts --origin http://localhost:3000
pnpm exec tsx --env-file=.env.local scripts/backfill-project-image-blur.mts --origin http://localhost:3000 --apply
```

The app must be configured for the same nonproduction Blob store as the images
in the local database. Use the same migration and backfill commands for a
development simulation of Preview with its isolated resources and explicit
environment configuration. [Vercel environment setup](./vercel.md)

### Preview

Apply with the Preview-scoped Turso URL and token in a private env file before
deploying. Use the isolated Preview DB and Blob store.

```sh
APP_ENV=preview pnpm exec tsx --env-file=.env.preview.local scripts/database.mts apply
```

For the backfill, load the Preview `CRON_SECRET` and operator credentials in a
private env file. The command verifies the exact ready Vercel deployment
against the configured project, repository, and current branch head before
sending credentials. Pass the deployment origin for the current Preview
(created within the last 24 hours). Load `VERCEL_TOKEN`,
`VERCEL_PROJECT_ID`, optional `VERCEL_TEAM_ID`, `GITHUB_TOKEN`,
`GITHUB_REPOSITORY`, `GITHUB_REPOSITORY_ID`, and the designated
`VERCEL_AUTOMATION_BYPASS_SECRET` for Preview acceptance.

```sh
pnpm exec tsx --env-file=.env.preview-acceptance scripts/backfill-project-image-blur.mts --origin "$PREVIEW_ORIGIN"
pnpm exec tsx --env-file=.env.preview-acceptance scripts/backfill-project-image-blur.mts --origin "$PREVIEW_ORIGIN" --apply
```

### Production

Use the approved CircleCI production migration job with a recorded recovery
point. After promotion, load the production `CRON_SECRET` privately into the
operator shell. Run the read-only dry run, then use `--apply` after obtaining
authorization for the production backfill. The application uses its own Turso
and Blob credentials for the write.
[CircleCI release workflow](./circleci.md)

```sh
pnpm og-images:backfill --origin https://www.gonzalopozo.dev
pnpm og-images:backfill --origin https://www.gonzalopozo.dev --apply
```

### Backfill behavior

The existing recovery endpoint handles backfill via authenticated `POST`.
It reads at most five project images per batch, with at most two workers, and
generates the same previews as upload. Updates are guarded by the image URL and
preview observed before processing. The command is safe to interrupt and rerun.
An ordinary apply run skips valid previews and reports unowned, missing,
oversized, invalid, or inaccessible originals with classified outcomes.
Projects without an image are omitted. Each batch with a confirmed or uncertain
write and the last batch of an apply run expire the public project data tag
and schedule the homepage for revalidation on the next visit. Dry runs only
report eligibility. The operation reads existing originals in place.
