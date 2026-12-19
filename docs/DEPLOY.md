# Deploy runbook — Vercel + Neon + Cloudflare R2 (free tier)

Everything here is the human (account/secret/click) work. The code is already wired:
Postgres via `@prisma/adapter-pg`, R2 via the `r2` storage driver, migrations via
`prisma migrate deploy` in the Vercel build, and reminders via a GitHub Actions cron.

## 0. Generate secrets (local shell)

```bash
openssl rand -base64 32      # BETTER_AUTH_SECRET
openssl rand -hex 32         # CRON_SECRET
npx web-push generate-vapid-keys   # VAPID public/private pair
```

## 1. Neon (Postgres) — free

1. Create a project at https://neon.tech.
2. Copy two connection strings from the dashboard:
   - **Pooled** (has `-pooler` in the host) → use as `DATABASE_URL`.
   - **Direct** (no `-pooler`) → use as `DIRECT_URL`.
   Both should include `?sslmode=require`.

## 2. Cloudflare R2 — free

1. Create a bucket at https://dash.cloudflare.com → R2.
2. Note your **Account ID** (R2 overview page).
3. Create an **R2 API token** (Object Read & Write) → gives an Access Key ID + Secret.
4. You will set: `STORAGE_DRIVER=r2`, `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET_NAME`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.

**Cost guardrails.** R2 is the one metered service in this stack that can actually
charge (Vercel, Resend and Neon have no card on file and pause rather than bill when
exhausted). `lib/storage-quota.ts` caps Attachment storage at 500 MB per Trip and 8 GB
across the app before R2 usage gets anywhere near a paid tier; at the 8 GB app-wide
ceiling a web-push goes to Admin Devices via `lib/admin-notify`, once per 24 hours. That
caps usage from inside the app, but it is not a billing cap — as a manual backstop, set a
Cloudflare billing notification on R2: Dashboard → Notifications → Add → Billing.

## 3. Google OAuth — free

1. https://console.cloud.google.com → APIs & Services → Credentials.
2. Create an **OAuth 2.0 Client ID** (Web application).
3. Authorized redirect URI: `https://<your-vercel-domain>/api/auth/callback/google`
   (you can add the real domain after the first Vercel deploy, then redeploy).
4. Copy the **Client ID** and **Client Secret**.

## 3b. Resend (Sign-in links) — free, optional

See `docs/resendDeploy.md` — account, domain and DNS, API key, the two Vercel env vars, redeploy, test.

## 4. Vercel — free (Hobby)

1. Import the GitHub repo at https://vercel.com (framework auto-detects Next.js;
   `vercel.json` already sets the build command).
2. Add **Environment Variables** (Production):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon **pooled** URL |
   | `DIRECT_URL` | Neon **direct** URL |
   | `APP_URL` | `https://teepeeapp.com` (no trailing slash — same value as the GitHub Actions variable in §5; the host is §4h). Resolves absolute `og:image` URLs and the approval email's link (`lib/site-url.ts`). Without it they fall back to Vercel's `VERCEL_PROJECT_PRODUCTION_URL` (when Vercel exposes system env vars), then `http://localhost:3000`. |
   | `BETTER_AUTH_SECRET` | from step 0 (Better Auth, ADR 0071). `AUTH_SECRET` is still read as a fallback, so an existing deployment's Vercel var keeps working without a rename. Set either one. |
   | `AUTH_GOOGLE_ID` | from step 3 |
   | `AUTH_GOOGLE_SECRET` | from step 3 |
   | `AUTH_RESEND_KEY` | optional — see docs/resendDeploy.md |
   | `AUTH_RESEND_FROM` | optional — `Teepee <signin@teepeeapp.com>` (docs/resendDeploy.md) |
   | `ALLOW_DEV_LOGIN` | `false` |
   | `ALLOWED_EMAILS` | comma-separated sign-in allowlist, e.g. `you@gmail.com,partner@gmail.com` (ADR 0057 — see §4c) |
   | `STORAGE_DRIVER` | `r2` |
   | `CLOUDFLARE_ACCOUNT_ID` | from step 2 |
   | `R2_BUCKET_NAME` | from step 2 |
   | `R2_ACCESS_KEY_ID` | from step 2 |
   | `R2_SECRET_ACCESS_KEY` | from step 2 |
   | `VAPID_PUBLIC_KEY` | from step 0 |
   | `VAPID_PRIVATE_KEY` | from step 0 |
   | `VAPID_SUBJECT` | `mailto:you@yourdomain.com` |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | same as `VAPID_PUBLIC_KEY` |
   | `CRON_SECRET` | from step 0 |
   | `NEXT_PUBLIC_APP_NAME` | e.g. `Trip Planner` |
   | `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | from §4j (optional — maps show a fallback without it) |
   | `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | from §4j (optional — maps show a fallback without it) |
   | `GOOGLE_MAPS_SERVER_KEY` | from §4j (server-only; used by Places lookups, the backfill and Travel times) |

   Without the browser key and Map ID every map renders its fallback instead of a map.
   **`NEXT_PUBLIC_*` values are inlined at build time**, so adding these to an *existing*
   deployment does nothing until you redeploy.

3. Deploy. The build runs `prisma migrate deploy` against `DIRECT_URL`, creating the
   schema on Neon, then `next build`.
4. Add your final Vercel domain to the Google OAuth redirect URI (step 3) if you didn't already, then redeploy.

## 4b. Deploying a migration that can break the running build (read before the next deploy)

The migration `prisma/migrations/20260812000000_cost_and_paid_amounts`
RENAMED columns and was applied to production on 2026-08-12 — the deploy
succeeded (`docs/archive/open-follow-ups.md`, `OPS-01`). It is kept here as the
worked example this hazard shape is named after, not as a pending step.
`vercel.json` runs `prisma migrate deploy && next build`, so for the length
of that build the old column names had already gone while the previous
deployment was still serving traffic: **every cost read would have 500d for
the length of the build**, and indefinitely had the build failed. (An
additive migration that only adds nullable or defaulted columns has no such
window on *reads* — but see below: two additive shapes open the identical
window on *writes* instead, so "additive" does not mean "no window".)

Procedure for a destructive migration like this one — kept as the template
for the *next* one, not as work still owed on this one:

1. **Rehearse on a copy.** Restore the latest Neon snapshot to a branch database
   (Neon → Branches → New branch from snapshot). Run
   `DATABASE_URL=<branch-url> npx prisma migrate deploy` against it. Record the
   row count the backfill touches:
   `SELECT count(*) FROM "Cost" WHERE "paidMinor" IS NOT NULL AND "paidAt" IS NULL;`
2. **Write the reverse migration first.** A rename reverses mechanically —
   keep the `ALTER TABLE ... RENAME COLUMN` inverse SQL in your pocket before
   deploying, so rollback is copy-paste, not composition under pressure.
3. **Deploy at a quiet moment** and watch the Vercel build to completion. The
   error window = migrate-finish → build-finish. If the build fails, either fix
   forward immediately or apply the reverse migration.
4. **Afterwards**, re-run the count from step 1 in prod and reconcile any
   legacy paid-without-date rows via the Budget page checklist (the app
   surfaces them — see `docs/archive/things-to-fix.md` P2-8).

**How this played out for `cost_and_paid_amounts`:** step 1's rehearsal was
never run; what closed the migration instead was post-hoc verification
against the already-applied schema. Step 4's reconciliation is done — the
count came back **0 of 33** `Cost` rows (`docs/archive/open-follow-ups.md`, `OPS-03`).

### The same window, on the write path

Everything above is about *reads* — a renamed column, so every cost read 500s
until the build lands. Two other SQL shapes open the identical window on
**writes**, and neither is a rename, so neither is caught by reading this
section's title:

1. **Adding a `NOT NULL` column with no default.** The moment the migration
   lands, the old build — still serving — writes `INSERT`s that omit the new
   column. Every one of them fails. Reads are fine throughout, so nothing in
   the read path warns you.
2. **Dropping a unique constraint an older client's `upsert` uses as its
   `ON CONFLICT` target.** Prisma compiles `upsert` against the constraint it
   knew at generate time. Drop or rename that constraint and the old build's
   upserts fail at the database, not in the app — again with reads untouched.

**Worked example — `20260920120000_share_links_per_audience`.** It was both at
once: `label` landed `NOT NULL` with its default dropped (the migration's
other new columns, the three `include*` toggles, keep `DEFAULT true` and
don't trigger hazard #1), and `DROP INDEX "ShareLink_tripId_key"` removed the
unique index the old build's `upsert` used as its `ON CONFLICT` target. For
the length of that build, the previous deployment could still read share
links but could not create or update one. The window passed and nothing is
known to have broken, which is exactly why it is worth writing down — the
failure was invisible from the read path the rest of this section describes.

**So: before deploying, check your migration SQL against the write path too.**
Ask what the *currently deployed* build's `INSERT`s and `upsert`s look like
against the *new* schema, not just its `SELECT`s. If either would fail, the
migration needs two deploys — additive first (nullable column, or add the new
constraint alongside the old), then the tightening one after the build that
writes to it is live.

### `20260916000000_digest_and_alarms` (applied — kept as the template for this check)

That migration dropped `Reminder.fireAt`, `sent`, `targetType` and `targetId`,
backfilling the new `date` column from `fireAt` before dropping it. It no
longer emptied the table, so a real Reminder would have survived the deploy —
which is why the pre-deploy count mattered: it was the one number that said
whether the world matched what ADR 0047 was written against.

The migration is applied in production — every migration in
`prisma/migrations/` is (`docs/archive/open-follow-ups.md`'s migration-state audit).
**The gate below is a one-time check that has been overtaken; it is not a
pending step for this migration.** It is kept as the template for the next
migration that needs the same kind of check run immediately before it:

```sql
SELECT count(*) FROM "Reminder";
```

Expect `0` **before running a migration like this one**. If it is non-zero,
stop and find out why before deploying. Nothing in the deployed app has ever
been able to write a `Reminder`: the add form sat inside `RemindersCard`,
which rendered only in the Travelling phase, and no Trip has reached it (ADR
0047). So a non-zero count means something is running that the migration
was not designed around, and the `targetType = 'COST_DUE'` delete may have
thrown away rows a Traveller wrote. (For `digest_and_alarms` itself, this
specific check's outcome was not recorded before the gate was overtaken; if
it matters retrospectively it needs a fresh production read, not a re-run of
the gate — `docs/archive/open-follow-ups.md`, `RM-01`.)

Migrations that carry this kind of count gate, run immediately before the
deploy that ships them:

- `20261013120000_lone_stop_takes_trip_dates` — run the count in the migration header first; expect a handful of rows (Cairns Work is one).
  - **Post-deploy:** the backfill leaves those Stops' timezone NULL (reads as
    UTC) and the app never revisits it. Before deploying, run the header's
    count query as a listing instead (after the deploy the backfill has
    dated these rows, so the `arriveDate IS NULL` filter no longer finds
    them) and keep the rows:

    ```sql
    SELECT s."id", s."name", s."countryCode" FROM "Stop" s JOIN "Trip" t ON t."id" = s."tripId"
    WHERE t."startDate" IS NOT NULL AND t."endDate" IS NOT NULL AND s."arriveDate" IS NULL
      AND (SELECT count(*) FROM "Stop" s2 WHERE s2."tripId" = s."tripId"
           AND s2."forkId" IS NOT DISTINCT FROM s."forkId") = 1;
    ```

    After the deploy, set each one by hand:
    `UPDATE "Stop" SET "timezone" = '<IANA zone>' WHERE "id" = '<id>';`
    (Cairns → `Australia/Brisbane`).
- `20261014120000_trip_home_timezone` — no count gate; the backfill only fills
  `Trip.homeTimezone` from each Home base's country (unknown country stays NULL,
  which keeps the old far-end behaviour). No Transport times change.
  - **Post-deploy:** the country guess for Australia is Sydney, so set the Gold
    Coast Trip to Brisbane (no daylight saving) by hand:

    ```sql
    SELECT "id", "name", "homeName", "homeTimezone" FROM "Trip" WHERE "name" = 'Christmas in Europe 2026';
    UPDATE "Trip" SET "homeTimezone" = 'Australia/Brisbane' WHERE "id" = '<id from the SELECT>';
    ```

    Then its two Home flights read 17:50 (Gold Coast departure) and 17:30
    (Brisbane arrival). It can also be set in Trip settings → Home base timezone.

## 4c. Pre-deploy checklist — the rollout gate (`feat/rollout-gate`)

The branch that closes the architecture sitrep's shortlist. It ships the
sign-in gate (ADR 0057), per-Traveller Journal entries (ADR 0058) and the
error sink (ADR 0059), plus one migration,
`20260922000000_rollout_gate`. Work through this in order.

1. **Set `ALLOWED_EMAILS` in Vercel (Production) before the deploy.**
   Comma-separated, case-insensitive; your own address and any co-Traveller's.
   This is **belt-and-braces, not load-bearing**: the migration backfills the
   `AllowedEmail` table from every existing `User`, so everyone who already
   holds an account is admitted at the moment the gate starts being enforced
   even if this variable is empty. Set it anyway — it is the break-glass path
   back in if the table is ever wiped or restored empty, and it is not a
   `NEXT_PUBLIC_*` value so it takes effect without a rebuild.

2. **Deploy at a quiet moment, and do not write a Journal entry while the
   build runs.** The migration changes `JournalEntry`'s unique key from
   `(tripId, date)` to `(tripId, date, authorId)`, which means dropping the
   index the *currently deployed* build's `upsert` uses as its
   `ON CONFLICT (tripId, date)` target — the second write-path shape §4b
   describes. For the length of the build, the old build can still read
   Journal entries but cannot save one. §4b prescribes two deploys for this
   shape; **one is being taken deliberately** (ADR 0058), because this ships
   before TEEPEE opens to more Travellers, so the only people who can be
   mid-save are you and one co-Traveller. Watch the build to completion. An
   empty Journal table would *not* have made this safe — the failure is a
   missing `ON CONFLICT` target, not a row collision.

   **If the migration aborts, every later deploy dies until you clear it.**
   The database itself rolls back cleanly (each migration runs in one
   transaction), but Prisma leaves a `_prisma_migrations` row with
   `finished_at` NULL, and `prisma migrate deploy` then refuses to do anything
   at all with **P3009 — migrate found failed migrations**. Every subsequent
   build fails with the same error, including builds of code that has nothing
   to do with the migration, which reads as "the deploy pipeline is broken"
   rather than "one migration needs acknowledging". Clear it against
   `DIRECT_URL` (not the pooled URL), then redeploy:

   ```bash
   DATABASE_URL="$DIRECT_URL" npx prisma migrate resolve --rolled-back 20260922000000_rollout_gate
   ```

   Only use `--rolled-back`. `--applied` tells Prisma the migration succeeded
   and it will never be run again — on a migration that actually failed, that
   permanently desynchronises the schema from the ledger.

3. **The pending `whatsNewSeenAt` migration ships alongside this one.**
   `20260921120000_user_whats_new_seen_at` has not been deployed yet either.
   It is additive and nullable, so it opens no §4b window of its own; it just
   needs to be known about rather than discovered in the build log.

4. **After the deploy: publish the Google OAuth app.** This is Cloud Console
   work, not code. ADR 0057 moves admission into TEEPEE's own allowlist, so
   the Console's test-user list stops being a second, invisible door — but
   the 100-test-user ceiling only disappears once the app is published. The
   consent screen wants an app name, a support email, a developer contact, an
   authorised domain, and privacy-policy and terms URLs; `/privacy` and
   `/terms` now exist for exactly this and are linked from the Landing's
   Legal nav (under the hero's Sign in / Request access buttons). TEEPEE
   requests only the non-sensitive `openid email profile` scopes, so
   publishing needs no paid security assessment. **Verify Google's current
   requirements at the time you do it** — this reflects the policy as
   understood on 2026-09-22.

5. **Consider enabling R2 bucket versioning — recommended, not required.**
   What actually protects a deleted attachment is the app-level retention
   this branch added: `scheduleBlobDeletion` records the key in `DeletedBlob`
   instead of destroying the object, and `npm run sweep:blobs` destroys it
   only once no live database backup can still reference it (35 days).
   Bucket versioning is a second, independent net under that; it is not the
   thing the restore story depends on.

6. **Verify against the live database and a real browser.** Everything this
   branch could not check without Postgres or a browser is listed, with exact
   steps, in `docs/archive/rollout-gate-manual-verify.md`. The lockout check (an
   invited Traveller signing in **twice**, across the Invite-acceptance
   boundary) is the one to do first.

> ### ⚠ Never run `npm run sweep:blobs -- --execute` from a machine holding `.env.production.local`
>
> `--execute` destroys storage objects, and on the operator's machine it
> destroys them *wrongly*. It is safe only when `STORAGE_DRIVER` genuinely
> resolves to the production driver (`r2`) for that process. That file sets
> `STORAGE_DRIVER="local"` and `load-env` applies it with `override: true`, so
> an inline `STORAGE_DRIVER=r2` prefix is silently discarded. The run then
> pairs the **production database** with the **local-disk driver**, whose
> `delete()` is `fs.rm(..., { force: true })`: a silent no-op for a key that is
> not on this laptop. Result: every `DeletedBlob` row deleted, every R2 object
> left alive and permanently orphaned, and `destroyed N, failed 0` printed as
> if it had worked. The `--execute` refusal does not catch it, because the
> variable is set, just to the wrong thing.
>
> The printed `Storage driver:` line is the only reliable confirmation of what
> a run acts through. If it does not say `r2`, do not run `--execute`. A real
> sweep belongs on a host configured for R2. Dry runs (`-- --days=1`) are safe.
> Full history: `docs/archive/rollout-gate-manual-verify.md` §3.1a.

## 4d. Feedback note site — deploy order (`feat/feedback-site-tag`)

`prisma/migrations/20260926000000_feedback_note_site` adds the nullable
`FeedbackNote.site` column that this branch's code selects and writes.
**Deploy production — the migration included — before this code reaches any
preview or beta**, including a preview Vercel creates just from pushing this
branch. New code against the old (unmigrated) schema is the direction §4b's
worked examples don't cover: `VIEW_SELECT` includes `site`, so every
`listFeedbackNotes` and `createFeedbackNote` call 500s (Prisma P2022, column
does not exist) until the production migration has run. It's non-destructive
— a failed send stays in the offline queue and the flush retries it once the
column exists — but it will look broken on that preview until then. Once
`main` has deployed with the migration applied, merging `main` into `beta` is
safe (the column already exists in the shared database).

`site` also depends on `VERCEL_GIT_COMMIT_REF` being exposed to the running
function, not just `VERCEL_ENV`. Vercel always exposes `VERCEL_ENV` at
runtime, but the Git system variables (`VERCEL_GIT_COMMIT_REF` among them)
only reach the runtime when the project's "Automatically expose System
Environment Variables" setting is on (the default for new projects). If it's
off, every beta note records as `preview` instead of `beta` — still not
`main`, so it fails safe, but it lands in the wrong inbox section with the
wrong chip. **The check:** after beta is deployed, write one Feedback note
from beta and confirm both the panel chip and the pulled inbox show it as
**Beta**. If either shows "Preview" instead, turn the setting on and redeploy.

## 4e. 2026-10-06 batch — deploy order (`chore/codebase-audit-2026-10-06`)

This branch carries two migrations:

- `prisma/migrations/20261006120000_add_plan_order_indexes` — five indexes,
  no column changes.
- `prisma/migrations/20261006130000_trip_cover_small_key` — adds the nullable
  column `Trip.coverSmallKey`.

**Deploy production — the migrations included — before this code reaches any
preview or beta**, including the preview Vercel creates just from pushing this
branch. Preview and beta share the production database (§4d), and only a
production build runs `prisma migrate deploy` (`vercel.json`), so a preview of
this branch runs new code against the unmigrated schema.

The blast radius of the missing column is far wider than the cover. Prisma
selects every scalar column of a model by default, and the new client knows
`Trip.coverSmallKey`, so on a database without it **every** Trip query that
doesn't name its own `select` fails with P2022 (column does not exist) —
every `db.trip.findUnique/findFirst/findMany/update/create` returning the
whole row, and every `include: { trip: true }` on another model — not just
the cover upload and the cover route. On a preview that means most Trip
pages and many plan edits 500 until production has migrated. Nothing is
written wrongly (the queries fail before they run), but the preview looks
broken. The index migration has no such effect.

Once `main` has deployed with both migrations applied, merging `main` into
`beta` is safe (the column already exists in the shared database).

## 4f. 2026-10-09 — Claude connection (`feat/mcp-and-follow-ups-2026-10-09`)

This branch carries one migration,
`prisma/migrations/20261009120000_mcp_tokens_and_activity_source`:

- `CREATE TABLE "McpToken"` — a new table, nothing existing reads or writes
  it yet.
- `ALTER TABLE "Activity" ADD COLUMN "source" TEXT` — nullable, no default.

Additive, same shape as §4e: nothing existing breaks if this runs before or
after the code deploys, in either order, on preview or beta too.

`/api/mcp` goes live the moment this deploy ships — it is just another route
in the same Next app, so there is no separate "turn the endpoint on" step.
**Mint tokens only after the migration has applied** (`npx prisma migrate
status` showing it as applied, or the deploy having gone out): minting
before that fails at `McpToken.create` with "table does not exist" rather
than doing anything silently wrong, but there's no reason to race it.

`McpToken` and the operator token script this section describes are gone as
of §4g below. See `docs/connect-claude.md` for how a Traveller connects a
Claude client today, by signing in rather than by a minted token.

## 4g. 2026-10-12 Better Auth and the Claude OAuth connection (ADR 0071, TC-06)

This branch moves sign-in from `next-auth` to Better Auth and turns the
Claude connection from an operator-minted token into normal OAuth sign-in.
It carries one migration, `prisma/migrations/20261012120000_better_auth`.
It is additive for the Auth.js tables (`Account`, `Session`,
`VerificationToken` stay, for now, see below), it creates Better Auth's own
session, account, verification, JWKS and OAuth-provider tables, it copies
Google account links from `Account` into the new `AuthAccount` table in SQL
inside the migration, it adds `User.isEmailVerified` (Better Auth's
verified flag) and backfills it for anyone with an Auth.js verified date or a
Google link, and it drops `McpToken` (superseded by OAuth access tokens).
Auth.js's `User.emailVerified` timestamp is left exactly as it was.

**Before this deploys:**

- Set `BETTER_AUTH_SECRET` in Vercel (Production and, separately, the beta
  environment if it has its own env scope), or leave the existing
  `AUTH_SECRET` in place, since it's read as a fallback. Either name works,
  you don't need both.
- **Add the beta site's Google OAuth callback** in the Google Cloud Console
  before beta sign-in works: `https://<beta host>/api/auth/callback/google`,
  alongside the production one from §3. Sign-in on beta otherwise fails at
  Google with a redirect-URI mismatch.
- `MCP_REDIRECT_HOSTS` is optional, only needed if a Claude client other
  than claude.ai, claude.com, one of Anthropic's own hosts, or a loopback dev
  client needs to be allowed as a redirect target.

**The migration runs in the build as it always has** (`prisma migrate
deploy` inside the Vercel build, §4b), including the Google-link copy and
the verified-email backfill described above. There is nothing to run
separately.

**Everyone signs in again once.** Better Auth's session table and cookie are
different from Auth.js's, so every existing session is invalidated by this
deploy, including yours. This is expected, not a sign something went wrong.

**The old Auth.js tables (`Account`, `Session`, `VerificationToken`) are kept
for one release** rather than dropped in this migration, in case a rollback
is needed. Dropping them, and the migration's Google-link copy that depends
on `Account` existing, is `docs/archive/open-follow-ups.md` TC-13, once main has run
on Better Auth for a release.

**What a rollback does and doesn't restore.** Redeploying the previous build
(promoting the last Auth.js deployment) needs no reverse SQL for sign-in. The migration only added to `User`, and the
Auth.js tables and columns are untouched, so the old build reads User rows and
signs people in as before (everyone signs in again once more, because its
sessions are Auth.js's). It does not restore the Claude connection: `McpToken`
is dropped, so the old build's operator tokens are gone and its `/api/mcp`
accepts nothing. Claude connections made on the Better Auth build work again
once it is rolled forward, since their rows are kept. Don't run `prisma migrate resolve` for
this migration on a rollback. The rolled-back build simply ignores the new
tables and columns.

**`OauthResource` gains a row per deployment host.** Better Auth seeds the
MCP resource (`https://<host>/api/mcp`) for every host the deployment answers
on, at startup, which includes the build. So production, beta and every
preview's own URL each leave a row behind. They are harmless (a token is
only accepted by the host it was issued for), and preview rows can be pruned
whenever you like: list them with
`SELECT "identifier" FROM "OauthResource"`, then delete the preview hosts'
rows by `"identifier"`, keeping production's and beta's. A row that is still
needed is simply seeded again on that host's next start.

See `docs/connect-claude.md` for how a Traveller connects a Claude client
now. It's a normal sign-in, the same way you do in the browser, no token to
mint.

## 4h. Domains — teepeeapp.com is canonical (ADR 0066)

Teepee answers at **`https://teepeeapp.com`**. `teepee.camxanhq.com`, the host it lived on
until 2026-10-02, stays attached to the Vercel project and answers every request with a 301
to the same path on the new host. The redirect is a Vercel domain setting, not code, so this
section is the only place in the repository that says it exists. Nothing in the app names
its own host: Better Auth builds the sign-in callback from the request, and
the absolute URLs the server mints come from `APP_URL` (`lib/site-url.ts`).

Four hosts. DNS lives in Cloudflare; every record is **DNS-only** (grey cloud), because Vercel
issues the certificates. Use the record values Vercel's Domains page shows at the time; these
are its usual ones.

| Host | Job | Cloudflare record | Vercel |
|---|---|---|---|
| `teepeeapp.com` | Canonical. Production. | `A @ → 76.76.21.21` | Production domain, primary |
| `www.teepeeapp.com` | Redirects to the apex. | `CNAME www → cname.vercel-dns.com` | Redirect to `teepeeapp.com` (Vercel's default for the non-primary) |
| `beta.teepeeapp.com` | The `beta` branch's latest deploy — testers use this, not the preview URL. | `CNAME beta → cname.vercel-dns.com` | Assigned to Git branch `beta` |
| `teepee.camxanhq.com` | **Never removed.** 301 to `https://teepeeapp.com/<path>`. | unchanged (`CNAME → cname.vercel-dns.com`) | Stays attached; **Redirect to** `teepeeapp.com`, status **301** |

`beta.teepeeapp.com` still records Feedback notes as site `beta`: the host is assigned to
the branch, so `VERCEL_ENV=preview` and `VERCEL_GIT_COMMIT_REF=beta` are what they were (§4d).

### The move, in the order that keeps sign-in working

Steps 1 and 2 are safe to do any time before the switch; step 4 is the switch.

1. **Google OAuth** — Cloud Console → APIs & Services → Credentials → the Web client. Add the
   authorised redirect URIs `https://teepeeapp.com/api/auth/callback/google` and
   `https://beta.teepeeapp.com/api/auth/callback/google`; keep the old one for now. On the
   consent screen add `teepeeapp.com` to **Authorised domains** (a published app requires
   each redirect URI's domain to be listed). Google accepts extras at any time; nothing
   changes until a request arrives from the new host.
2. **Resend** — Domains → Add domain `teepeeapp.com`, add the records it shows to Cloudflare
   (DNS-only), wait for Verified. Details in `docs/resendDeploy.md`.
3. **Cloudflare DNS** for `teepeeapp.com` — the three records in the table, DNS-only.
4. **Vercel** — Project → Settings → Domains. Add `teepeeapp.com` (primary),
   `www.teepeeapp.com` (redirect to the apex) and `beta.teepeeapp.com` with Git branch
   `beta`. Then edit `teepee.camxanhq.com`: **Redirect to** `teepeeapp.com`, status **301**.
   Do not remove it, now or later.
5. **Env** — Vercel Production: `APP_URL=https://teepeeapp.com` and
   `AUTH_RESEND_FROM=Teepee <signin@teepeeapp.com>`. GitHub → Settings → Secrets and
   variables → Actions → Variables: `APP_URL=https://teepeeapp.com`. **Redeploy production**:
   `APP_URL` is read at module scope for `metadataBase` and by the approval email.
6. **Verify** — from a shell:

   ```bash
   curl -sI 'https://teepee.camxanhq.com/trips/x?y=1'       # 301, Location: https://teepeeapp.com/trips/x?y=1
   curl -sI https://www.teepeeapp.com/                      # 3xx → https://teepeeapp.com/
   curl -sI https://teepeeapp.com/                          # 200, server: Vercel, strict-transport-security present
   curl -sI https://beta.teepeeapp.com/                     # 200
   curl -s  https://teepeeapp.com/ | grep -o 'og:image[^>]*'   # an absolute URL on teepeeapp.com
   ```

   In a browser and on the dashboards: Google sign-in on both hosts; a Sign-in link email
   arrives from `signin@teepeeapp.com` with a `teepeeapp.com` callback; Trip Settings →
   Sharing → Copy gives a `teepeeapp.com` URL and an old `teepee.camxanhq.com` share link
   still opens; Actions → Digest cron → Run workflow logs HTTP 200; one Feedback note written
   on `beta.teepeeapp.com` shows the **Beta** chip.

### Things that are not bugs

- **The GitHub `APP_URL` variable is not optional.** The Digest cron's `curl` does not follow
  redirects, and would drop its bearer token across hosts if it did. Left on the old host it
  gets a 301, the job fails on any non-2xx (§5), so GitHub emails the owner.
- **A new origin costs every Traveller once.** Sign in again (cookies are per host). A PWA
  installed from the old host opens out of scope after the 301 — reinstall from the new host,
  where the Install nudge shows again because its dismissal is stored per origin. Push
  subscriptions on the old origin keep delivering through the old service worker until that
  browser forgets it; re-enabling on the new host creates a fresh subscription and stale
  rows are pruned on the next 404/410. A Feedback note queued offline on the old origin and
  never flushed is stranded.
- **The old host is never removed.** Share links and calendar feed subscriptions already
  handed out point at it. A calendar client that gets NXDOMAIN does not complain; it stops
  syncing.

## 4i. 2026-10-14 Booking import (`feat/ai-booking-importer`)

`prisma/migrations/20261014130000_ai_usage` adds the new `AiUsage` table only. The
deployed build never reads or writes it, so there is no §4b window: one deploy.
Nothing AI happens until `ANTHROPIC_API_KEY` is set ("Enabling AI" below).

## 4j. Google Maps Platform (ADR 0076)

Every map renders on Google Maps. This is the one-sitting checklist; do it top to
bottom after the branch work is merged and before the push. Nothing in the code
waits on it — without keys every map shows its fallback ("The map isn't available
right now.") and the pages keep working.

**Cost rule.** Every Google API Teepee calls gets a per-day quota of **Teepee's share
(now all) of its free monthly allowance ÷ 30**. A month inside the quota cannot
leave the free allowance, so the bill is $0 by construction. Free usage is granted
per SKU **per billing account**; the account is no longer shared, because the
property tracker's Google usage stopped on 2026-11-06. The share is `GOOGLE_SHARE`
in `lib/google-budget.ts`. Free usage is per calendar month per billing account, so
the console per-day quotas (step 6) must be at the share-1 values (333 for each
Essentials method) **before** the deploy that ships `GOOGLE_SHARE = 1`: the app's
own counters allow up to `dailyCap(...)`, and a console refusal is stored as an
ERROR Travel time with a 24 h cooldown. Raise them on or after 2026-12-01, or
earlier only once Billing → Reports shows the property tracker's November usage
left room.

1. **Project.** console.cloud.google.com → create project `teepee`, billing account
   = the existing one (the one hometracker used).
2. **Enable APIs** (APIs & Services → Library): Maps JavaScript API, Places API (New),
   Geocoding API, Routes API, Maps Static API.
3. **Browser key** (Credentials → Create API key). Application restriction: HTTP
   referrers —
   - `https://teepeeapp.com/*`
   - `https://beta.teepeeapp.com/*`
   - the Vercel preview pattern (your team's `https://*-<team>.vercel.app/*`)
   - `http://localhost:3000/*`

   API restriction: Maps JavaScript API, Maps Static API and Places API (New) only.
4. **Server key** (a second API key). API restriction: Routes API, Geocoding API,
   Places API (New) and Maps Static API. Branches 2 and 3 (Places, Travel times) call these from the
   server; the env var is set now so nothing needs touching later. Do not give it
   to the browser.
5. **Map ID.** Google Maps Platform → Map Management → Create map ID: type
   JavaScript, **Vector**. Create a Map Style for it (Map Styles) with a light and a
   dark look and attach it to the Map ID; the app picks the scheme from the theme.
   Advanced Markers (the pins) require a Map ID.
6. **Per-day quotas** (IAM & Admin → Quotas & System Limits, or each API's Quotas
   tab; set a per-day limit on the request metric). Do this before the deploy
   that ships `GOOGLE_SHARE = 1` (see the cost rule above):

   | API / SKU | Free monthly | Per-day quota (share ÷ 30) |
   |---|---|---|
   | Maps JavaScript — Dynamic Maps | 10,000 | 333 |
   | Geocoding (Essentials) | 10,000 | 333 |
   | Routes — Compute Routes (Essentials; covers walk, drive and public transport) | 10,000 | 333 |
   | Places — Place Details (GetPlace, one cap) | 10,000 | 333 |
   | Places — Autocomplete ("Autocomplete Requests") | 10,000 | 333 |
   | Places — Text Search (IDs only — free) | unlimited | 1,000 (runaway cap) |
   | Maps Static | 10,000 | 333 |

   Note on the Maps Static row: the console quota is one per-project pool shared
   by both keys. The app counts only Share-link-preview fetches
   (`takeGoogleQuota("static-maps")`, UTC day); every Share page view
   spends one uncounted load (the browser cache absorbs repeats). A
   crawler burst can use the pool and break Share images until Google's
   Pacific-time reset; the images then fall back (the Share page shows the live map).

   Notes on the Places rows:
   - **Place Details is one cap.** Google quotas are per API method, not per SKU:
     the single GetPlace cap of 333/day covers the Essentials picks, the server
     venue lookups, the Enterprise calls (opening hours) and the Pro status
     re-checks (`venue-status`, held to at most 80/day by the app) together.
   - **Enterprise is held to 33/day by Teepee, not the console.** The app's own
     `GoogleUsage` counter (`dailyCap("venue-details")`) gates every
     Enterprise call; past it a venue pick still fills the location but not the
     hours or link. Read today's count (UTC day) with
     `SELECT * FROM "GoogleUsage" WHERE day = to_char(now() at time zone 'utc','YYYY-MM-DD');`
   - **Autocomplete** bills per request only for abandoned sessions and for the
     first 12 requests of a session (a session that ends in a pick is covered by
     the pick). 333/day is the whole 10,000/month free allowance ÷ 30; the app debounces 350 ms and starts at 3 characters.

   Re-read Google's pricing page for the current free allowances before typing
   numbers; the rule is the source of truth, the table is today's arithmetic.
   Quota exhaustion is meant to degrade, never fail: maps show their fallback,
   Travel times fall back to estimates, saves succeed without coordinates. For
   the maps that is expected but unverified — step 11 checks it.

   Every map mount is likely a billable Dynamic Maps load: each page view with a
   map, each theme flip (the map remounts in the new scheme), and the Plan's mini
   map and its Route map dialog separately.
7. **Budget alert.** Billing → Budgets & alerts on the billing account: alerts at $1
   and $5.
8. **Env vars.** In Vercel (Settings → Environment Variables), for **Production and
   Preview**, and in `.env.local`:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | browser key from step 3 |
   | `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | Map ID from step 5 |
   | `GOOGLE_MAPS_SERVER_KEY` | server key from step 4 |
   | `NEXT_PUBLIC_GOOGLE_MAPS_STATIC_MAP_ID` | optional: a Map ID of platform type Static, only if the step 5 Map ID renders unstyled in images (step 11) |

9. **Redeploy.** `NEXT_PUBLIC_*` values are inlined at build time: adding or changing
   the browser key or Map ID does nothing until a new build. Redeploy after step 8.
10. **Check.** Open a Trip, a Day, the Wishlist and the Globe in light and dark. If a
    map shows the fallback with a key set, the usual cause is a referrer that does not
    match the host (Google refuses the key; the app lands on the fallback rather than
    breaking) — check the browser console for `RefererNotAllowedMapError`.
11. **Pre-push checks** (with a dev key, locally):
    - **Over quota.** Set the Dynamic Maps per-day quota on the dev key's project
      very low (e.g. 2), load maps past it, and confirm each map shows the app's
      fallback ("The map isn't available right now.", or "The map didn’t load"
      on the Your travels card and the Home tile) — not Google's grey "This page
      can't load Google Maps correctly" box. Put the quota back to the step 6 value afterwards.
    - **Places picks** (with the real browser and server keys from steps 3 and 4,
      in the `teepee` project whose billing you will read, not a dev key from
      another project; one pick per field kind): a Stop / region, an Item venue
      (confirm opening hours and the link fill), a Transport end, and a Globe pin.
      Then open Billing → Reports for the `teepee` project and confirm
      **Autocomplete Session Usage** appears — proof that sessions terminate. If
      only "Autocomplete Requests" shows, every keystroke is billing per request:
      stop and fix before the push.
    - **Static map images.** Open a Share link locally; confirm
      the image renders styled with the existing Map ID. If it renders unstyled
      or errors, create a Map ID of platform type Static with the same Map Style
      attached and set `NEXT_PUBLIC_GOOGLE_MAPS_STATIC_MAP_ID` (Vercel
      Production+Preview and `.env.local`).
    - **Attribution.** Confirm Google's logo and attribution row is not covered
      on the Your travels card (title pill, chips, "Open Globe →" pill) and on
      the desktop Home route tile (view chips, inset cards), in light and dark.
12. **Backfill places** (last, after the deploy is live; moves existing rows onto
    Google place IDs and fills Item hours/links only where empty). Run against
    the production database from your machine with the server key in the env.
    Production on 2026-10-30: ~128 location rows, 61 venue Item families.
    1. Raise the per-day quotas for the hour, sized for one dry run plus one
       execute of its plan: **Geocoding 500/day** and **Place Details (GetPlace)
       500/day**. Text Search (IDs only) is already 1,000. The dry run geocodes
       every row and Text-Searches each Item, stay and Marker (with an
       Essentials GetPlace per venue found); the execute makes no location
       lookups, only the Enterprise GetPlace per planned venue Item (at most
       61). The script bypasses Teepee's 33/day Enterprise counter by design,
       which is why the console quotas are what hold it.
    2. `npm run backfill:places` (the dry run). It prints every row as
       `kind id · "query" · old → new · km · VERDICT · [venue|address] matched address`
       and writes `backfill-places-plan.json` in the working directory
       (git-ignored): the rows it would write, the exact columns, and which get
       Enterprise details. It writes nothing to the database. Read the rows,
       NEW ones especially (judge them by the matched address). Rows with
       nothing to look up are NO-ANCHOR; moves beyond tolerance are TOO-FAR;
       a pinned row where only the address matched is ADDRESS-ONLY; none of
       these are in the plan. ERROR means Google refused the lookup: five in a
       row stop the run with "Google is refusing lookups: check the
       Geocoding/Places quotas." and no plan (an earlier plan file is deleted).
       Give `[address]` matches on NEW Items a second look: the Item had no
       pin, so the point is only the address or area, not the venue.
       To skip a row, delete it from backfill-places-plan.json before
       --execute (the file is re-validated).
    3. `npm run backfill:places -- --execute` applies exactly that plan file
       (or pass a path after `--execute`). It refuses a plan older than 24 hours
       and skips any row that changed since the plan (its place, point, or the
       name/address it was looked up by). If it stops (five failed detail calls
       in a row stop it too), raise the quota and run the same command: written
       rows are skipped and Items whose details failed (listed at the end) are
       retried.
    4. Put the Geocoding and GetPlace quotas back to the step 6 value. Delete the plan file.
13. **Fill Travel times** (last, after the places backfill: the backfill moves
    points without running the after-save hook that normally looks Travel times
    up, so every existing Trip starts with estimates).
    1. Raise the console quota for **Routes (Compute Routes Essentials)** to
       **500/day** for the hour. The app also counts Routes calls itself and
       stops at its daily cap, so the run below passes `--cap 500` to lift that too.
    2. `npm run travel-times:refresh` (dry run). It prints how many keys each
       Trip needs (a count, not the keys), upcoming Trips first, and calls
       nothing.
    3. `npm run travel-times:refresh -- --execute --cap 500` looks them up.
       Each Trip is refreshed in passes of up to 40 calls until a pass fetches
       nothing or the day's cap is reached; only if the cap stops it, run the
       same command again (after the quota allows). If every call in a pass
       fails (Google refusing: the console quota, or 429s), the run stops with
       an error instead of moving on to the next Trip: fix the quota and run it
       again (the keys that failed retry after their 24 h cooldown).
    4. Put the console Routes quota back to the step 6 value. `--cap` only lifts the app's
       cap for this script's run, but the run's calls still count against the
       app's own counter for that UTC day, which is now past the daily cap. So for the
       rest of that UTC day, saves in the app look nothing up and their new hops
       stay estimated; they fill on the next save (or operator run) after
       midnight UTC. That is expected.
    5. **Check.** Open one real Day with a Day map: pick a day within the next
       90 days with timed Items, or one on a Drive Stop. Its hops draw as solid
       route lines, and a tight-connection Flag reads without "(estimated)".
       Public-transport hops on a day more than 90 days out, or after an
       untimed Item (no departure to look up), stay dashed by design unless a
       real short walk covers them.

    Maintenance: public-transport times for Trips more than 90 days out, and
    lookups that failed (retried only after their 24 h cooldown), only fill on a
    later edit or an operator run. Run
    `npm run travel-times:refresh -- --execute` occasionally (e.g. monthly) if
    you want them filled sooner.

14. **Fill Regions and warm public holidays** (last, after the places backfill:
    Public holidays need each Stop, Home base and Transport end's country and
    Region; rows saved from now on fill themselves, existing ones do not).
    1. `npm run regions:fill` (dry run). It looks up every Stop, Home base and
       Transport end that has a place ID but no Region (Transport ends also
       missing a country) and prints `kind id · place · → country / Region` per
       row, then totals. Nothing is written. Five lookups failing in a row stop
       it with "Google is refusing lookups: check the GetPlace quota."
    2. `npm run regions:fill -- --execute` writes them, only where the Region
       (or country) is still empty; it never overwrites. About 50 GetPlace
       Essentials lookups, inside the step 6 quota.
    3. Both modes then fetch Google's public holiday feeds for every country
       the Trips touch. The feeds are public: no key, no quota.

## 4k. 2026-11-18 Desktop polish and travel warnings (`feat/desktop-polish-travel-warnings`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261118120000_hop_mode_ends_at_marked_fine` — adds nullable
  columns to `Item` (the Ends at place) and two new tables, `HopMode` and
  `FlagDismissal`.

Applying it under the old build is safe: the columns are nullable and the tables
are new, so the code already running neither selects nor writes them. The reverse
is the risk. Beta and previews share the production database (§4d) and do not run
migrations, so new code on either reads the new `Item` columns and the new tables
before they exist, and Trip pages and plan edits fail with P2022 or a missing table
until production has migrated.

**Deploy `main` first, confirm the migration applied (the production build log shows
`migrate deploy`), and only then push `beta`.** Do not push `main` and `beta`
together, and do not let a preview of this branch run before `main` has deployed.

## 4l. 2026-11-20 Usage (`feat/usage`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261124120000_usage` — adds two new tables, `UsageRecord` and
  `UsageSwitch`, with CHECK constraints that hold every name to the lists in
  `lib/usage/lists.ts`.

Applying it under the old build is safe: the tables are new, so the code already
running never touches them. The reverse is the risk. Beta and previews share the
production database (§4d) and do not run migrations, so new code on either before
production has migrated gets a 503 from `/api/usage` (browsers back off from it and
Travellers see nothing), and the Admin page's Usage section says it couldn’t be read.

**Deploy `main` first, confirm the production build log shows `migrate deploy` applying
`20261124120000_usage`, confirm the site is live, and only then push `beta`.** Never push
`feat/usage` itself first: its preview runs against the shared database.

Then check on the live site:

1. `/admin` shows Usage with Recording on.
2. After a minute of browsing a Trip, the total has grown.
3. Turn recording off from the Usage section on `/admin`, wait a minute (servers catch up
   within 30 seconds), note the total, browse for a minute, and the total does not move. Turn it back on; each device picks that up at its next page
   load. Nothing needs a deploy to switch it either way.

Usage records older than 180 days are deleted by the nightly `purge-trips` job (§5); a
failure in that step is reported but does not fail the job.

## 4m. 2026-11-22 Phone fixes and Feedback pictures (`feat/phone-fixes-2026-11-22`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261124130000_feedback_pictures` — adds one new table,
  `FeedbackPicture`, with a foreign key to `FeedbackNote` that cascades on delete.

Applying it under the old build is safe: the table is new, so the code already running
never touches it. The reverse is the risk. Only a production build runs
`prisma migrate deploy` (`vercel.json`); beta and previews share the production
database (§4d) and do not migrate. Until production has migrated, the Feedback panel on
a beta build or a preview of this branch reads and writes a table that does not exist,
so its log fails to load, sending any note fails (the saved note is read back with its
pictures), and pictures fail to upload; and `npm run feedback:pull`
run from this branch fails the same way, because it selects each note's pictures.

**Deploy `main` first, confirm the production build log shows `migrate deploy` applying
`20261124130000_feedback_pictures`, confirm the site is live, and only then push
`beta`.** Do not push `main` and `beta` together, and do not let a preview of this
branch run before `main` has deployed.

## 4n. 2026-11-25 Travel details (`feat/travel-row-and-details-2026-11-25`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261125120000_transport_travel_details` — adds seven nullable text
  columns to `Transport`: `carrier`, `serviceNumber`, `seat`, `terminal`, `gate`, `coach`
  and `platform`. Nothing is backfilled.

Applying it under the old build is safe: the columns are new and nullable, so the code
already running never touches them. The reverse is the risk, and it has two parts.

Production must have run this migration before any other deployment that shares its
database runs code from this branch. Beta and previews share the production database
(§4d) and do not migrate, so until production has migrated, code that selects the new
columns fails with P2022 on a beta build or a preview of this branch.

Vercel runs `prisma migrate deploy` before `next build` on a production deploy
(`vercel.json`). So deploying `main` with the whole branch in one go is safe: the
migration applies first, then the build that reads the columns.

To try the branch on beta before it reaches `main`, first deploy `main` with only the
migration commit (the commit that adds the seven columns), confirm the production build
log shows `migrate deploy` applying `20261125120000_transport_travel_details` and the
site is live, and only then push the branch to `beta`. This does not survive a squash
merge, so merge the branch with a merge commit.

Rollback is redeploying the previous build. The columns can stay: nothing else reads them.

## 4o. 2026-11-25 Refunds (`feat/refunds-2026-11-25`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261125180000_cost_refund` — adds two nullable columns to `Cost`:
  `refundMinor` (integer) and `refundedAt` (timestamp). Nothing is backfilled.

Applying it under the old build is safe: the columns are new and nullable, so the code
already running never touches them. The reverse is the risk, and it has two parts.

Production must have run this migration before any other deployment that shares its
database runs code from this branch. Beta and previews share the production database
(§4d) and do not migrate, so until production has migrated, code that selects the new
columns fails with P2022 on a beta build or a preview of this branch.

Vercel runs `prisma migrate deploy` before `next build` on a production deploy
(`vercel.json`). So deploying `main` with the whole branch in one go is safe: the
migration applies first, then the build that reads the columns.

To try the branch on beta before it reaches `main`, first deploy `main` with only the
migration commit (the commit that adds the two columns), confirm the production build
log shows `migrate deploy` applying `20261125180000_cost_refund` and the
site is live, and only then push the branch to `beta`. This does not survive a squash
merge, so merge the branch with a merge commit.

Rollback is redeploying the previous build. The columns can stay: nothing else reads them.

## 4p. 2026-12-14 Forks removed (`chore/remove-forks`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261215120000_delete_fork_rows` — `DELETE FROM "Fork"` and nothing
  else. Deleting a Fork cascades to its rows. It adds, alters and drops nothing.
  Production held 0 Forks on 2026-12-14.

`prisma/schema.prisma` on this branch no longer declares the `Fork` table, the `forkId`
columns (`Stop`, `Chapter`, `Transport`, `Accommodation`, `Item`, `Cost`) or
`Trip.forksEnabled`, while the database still has them. That mismatch is intended until
the drop below.

Order for this branch: either order is safe. The old build against the migrated database
only sees no Forks. The new build neither reads nor writes the leftover columns, so beta
or a preview may run this branch before `main` has deployed.

The column drop is a separate branch, `chore/remove-forks-drop-columns`, carrying
`prisma/migrations/20261222120000_drop_fork_columns`. It must not merge until both of
these hold:

1. `main` has been live on this branch's code for a few quiet days.
2. Beta and every live preview are also on Fork-free code. They share the production
   database (§4d) and do not migrate, and the old code selects `forkId` and
   `forksEnabled` on every Trip page, so it would fail with P2022 once the columns are
   gone.

Rolling back: reverting this branch's code after its migration has run is safe, for the
same reason (no Forks existed). Rolling code back after the drop migration has run is not
possible without restoring the columns, so roll forward.

Backups: a dump taken before the drop has the old column layout. The restore runbook's
§4 loads each table with `\copy … CSV HEADER` after a `SELECT *` export; `HEADER` only
skips the first line, so the load is positional and a pre-drop dump will not load into
the post-drop tables without an explicit column list.

## 4q. 2026-12-14 Chapters removed (`chore/remove-chapters`) — deploy order

This branch is built on `chore/remove-forks` and must deploy after it or together with it.

It carries one migration:

- `prisma/migrations/20261216120000_delete_chapter_rows` — three statements: it clears
  each Stop's Chapter link (`Stop.chapterId` set to NULL), deletes all Chapter rows
  (`DELETE FROM "Chapter"`), and switches the Chapters setting off on every Trip
  (`Trip.chaptersEnabled` set to false). It adds, alters and drops nothing. Production
  held 0 Chapters, 0 Trips with Chapters switched on and 0 Stops placed in a Chapter on
  2026-12-14.

`prisma/schema.prisma` on this branch no longer declares the `Chapter` table,
`Stop.chapterId`, `Stop.chapterSortOrder` or `Trip.chaptersEnabled`, while the database
still has them. That mismatch is intended until the drop below.

Before this branch is merged, re-date the Release note "Chapters are gone: a trip now
reads as one plan, start to finish." in `lib/release-notes.ts`: set its `publishedAt` to
the time of the merge. That time must already be in the past when the test
suite runs and later than every other note's. Dismissing What's new stamps the later of
now and the newest note's instant, and a note is unread only when its `publishedAt` is
later than that stamp, so a stale instant means the note never shows as a banner for
anyone who dismissed What's new after it; it would appear only in the full list. A gap remains between that instant and the deploy
going live: a Traveller who dismisses What's new in that window (on the old build, or on
beta or a preview sharing the database) is stamped later than the note and will not get
the banner; the note still appears in the full What's new list.

Order for this branch: either order between `main` and beta is safe, for the same reasons
as §4p. The old build against the migrated database only sees no Chapters. The new build
neither reads nor writes the leftover table and columns, so beta or a preview may run this
branch before `main` has deployed.

The column drop is a separate branch, `chore/remove-chapters-drop-columns`. It must not
merge until both of these hold:

1. `main` has been live on this branch's code for a few quiet days.
2. Beta and every live preview are also on Chapter-free code. They share the production
   database (§4d) and do not migrate, and the old code selects the Chapter columns, so it
   would fail with P2022 once they are gone.

This drop and the Fork drop in §4p are independent and may ship in either order.

Rolling back: reverting this branch's code after its migration has run is safe, for the
same reason (no Chapters existed). Rolling code back after the drop migration has run is
not possible without restoring the columns, so roll forward.

Backups: a dump taken before the drop has the old column layout. As in §4p, the restore
runbook's load is positional, so a pre-drop dump will not load into the post-drop tables
without an explicit column list.

## 4q-2. 2026-12-19 First cuts: Print, Search, What's around, one Weather card (`chore/cut-leaves`) — deploy order

This branch carries no migration.

`prisma/schema.prisma` on this branch no longer declares `Trip.whatsAroundEnabled` or the
`NearbyCache` table, while the database still has them. That mismatch is intended: the code
deploy leaves both in the database on purpose. The new build neither reads nor writes them,
so either order between `main`, beta and a preview is safe.

The column drop is a separate branch, `chore/cut-leaves-drop-columns`. It must not merge
until both of these hold:

1. `main` has been live on this branch's code for a few quiet days.
2. Beta and every live preview also run the new code. They share the production database
   (§4d) and do not migrate, and the old code selects `whatsAroundEnabled`, so it would fail
   with P2022 once the column is gone.

Before this branch is merged, re-date the Release note "Search, Print and What's around are
gone, and the weather card is now one size on every screen." in `lib/release-notes.ts`, as
§4q describes: set its `publishedAt` to the time of the merge, already in the past when the
test suite runs and later than every other note's.

Rolling back: reverting this branch's code is safe for the database, since nothing was
migrated. Rolling code back after the drop migration has run is not possible without
restoring the column and table, so roll forward.

## 4r. 2026-12-15 Share visits (`feat/share-visits`) — deploy order

This branch carries three migrations:

- `prisma/migrations/20261217120000_share_visits`: creates three tables: `ShareVisit`,
  `ShareVisitBackfill` and `ShareVisitBackfillDay`.
- `prisma/migrations/20261217130000_share_visit_backfill`: inserts Vercel Web Analytics'
  totals for the two Share routes into the two backfill tables.
- `prisma/migrations/20261217140000_share_visit_backfill_snacks`: inserts the same totals
  for the snack board route (`/share/[token]/snacks`) and corrects two visitor-day figures.

All three add and drop nothing that already exists: no existing table or column is touched.

A fourth migration followed on its own branch (`chore/share-visit-backfill-15-dec`), after
the three above were live: `prisma/migrations/20261217150000_share_visit_backfill_15_dec`
inserts Vercel's totals for 2026-12-15 from 00:00 UTC to 16:15 UTC, when recording began,
so the backfill and the first recorded Share visit meet. It only inserts rows, and either
order between `main` and beta is safe for it.

Order for this branch: production must deploy before this code reaches beta or a
preview. Beta and previews share the production database (§4d) and do not migrate, and
Trip settings reads `ShareVisit` for each Share link's "Opened … times" line, so it would
fail there with P2021 (table does not exist) until production has run the migrations.
Deploy `main`, wait for its build to finish, then let beta or a preview pick this up.
Until production has migrated, on beta or a preview running this code, besides Trip
settings failing, the Share chooser cannot load Share links, Admin shows "Couldn't read
Share visits", and every Share page open answers 503 and files one "Share visit was not
stored" error report; all of it stops once production has deployed.

Rolling back: reverting this branch's code after its migrations have run is safe. The
three tables stay in the database, unused, and the old code neither reads nor writes
them.

Before this branch is merged, re-date the Release note "Each Share link now says how many
times it has been opened, and by how many visitors." in `lib/release-notes.ts`, as §4q
describes: set its `publishedAt` to the time of the merge, already in the past when the
test suite runs and later than every other note's.

Counts start on the day this deploys. A current link's line starts at "Not opened yet";
the earlier opens appear only in Admin's "Before recording began" line.

## 4s. 2026-12-16 On the road (`feat/on-the-road`) — deploy order

This branch carries one migration:

- `prisma/migrations/20261217160000_item_unplanned`: adds two columns to `Item`:
  `unplanned` (`BOOLEAN NOT NULL DEFAULT false`) and `addedById` (nullable `TEXT`). Both are
  additive, so the old code runs against the migrated database unchanged.

Order for this branch: **deploy production, the migration included, before this code
reaches beta or any preview**, as in §4d. Production migrates before it builds
(`vercel.json` runs `prisma migrate deploy && next build`); beta and previews do not
migrate, and they share the production database. New code against the unmigrated schema
fails every Item read with P2022 (column does not exist), because the Item selects now
include `unplanned` and `addedById`. Once `main` has deployed, merging `main` into `beta`
is safe: the columns already exist.

Before this branch is merged, re-date the Release note for On the road in
`lib/release-notes.ts`, as §4q describes: set its `publishedAt` to the time of the merge,
already in the past when the test suite runs and later than every other note's.

Rolling back: reverting this branch's code is safe for the database, since the two columns
stay and the old code ignores them. Once phones hold Unplanned items in the Outbox, roll
forward rather than back: a build from before this branch cannot send them (ADR 0082's
2026-12-16 amendment).

Feedback notes `cmxpzlyqr000108l0mmpll74o`, `cmxpzmm3t000008l5wiby88te` and
`cmxpznu5l000108jtmw9x0el6` are resolved only after Cam confirms the deploy is live, not on
the branch.

## 5. GitHub Actions cron (reminder delivery)

In the GitHub repo settings:
- **Secrets and variables → Actions → Secrets:** add `CRON_SECRET` (same value as Vercel).
- **Variables:** add `APP_URL` = `https://teepeeapp.com` (no trailing slash — §4e says why this must move with the host).

> **Note:** Land the cron route rename away from the Digest run hours (minute 17 of the hours above): GitHub reads the
> workflow from `main` at schedule time, Vercel needs a minute or two to deploy, and a run
> inside that gap 404s and costs one Digest.

The `Digest cron` workflow then pings `/api/cron/digest` at eleven fixed UTC hours,
at minute 17: **00, 06, 07, 10, 11, 13, 14, 19, 20, 21 and 23**
(`17 0,6,7,10,11,13,14,19,20,21,23 * * *`). The schedule is
deliberately not "every N minutes": each run asks the route to dispatch only to subscribers
whose *local* hour is inside the morning (06–08) or evening (20–22) window, so the hours
exist to land at least two runs inside each window for every zone we serve (Brisbane,
Makassar, Bangkok, London, Dublin, Berlin, Paris, Rome). The table of where each run lands
is in the header of `.github/workflows/digest-cron.yml`.

An "absorbed" run sends nothing: the dispatch ledger is keyed (user, trip, local date,
slot), so the second run inside a window is a no-op. That redundancy is deliberate cover
for a GitHub run delayed past its hour or dropped.

Trigger it once manually (Actions tab → Digest cron → Run workflow) to confirm it
returns 200. `lib/digest-schedule.test.ts` holds this schedule against the route's windows,
so removing an hour fails the suite rather than silently cutting a zone off.

**Limitation — the schedule is not universal.** Because the UTC hours are fixed and the
filter is a whole local hour, only zones whose offset lines one of those hours up with the
06–08 or 20–22 local window are served. Two cases to know about:

- **Whole-hour zones we do not cover yet.** UTC+10 is the near miss and the reason the
  10:00Z run exists: `Australia/Brisbane` never observes daylight saving, and
  `Australia/Sydney` is UTC+10 (AEST) for roughly seven months of the year. Without
  10:00Z, both get a morning Digest and **never the 8pm one** — the part of the feature
  people actually notice. Any other whole-hour offset needs the same check before a
  traveller relies on it.
- **Half-hour zones cost one more hour — not a code change.** `Asia/Kolkata` (UTC+5:30)
  and `Asia/Kathmandu` (UTC+5:45) land in no window on the hours above, so today they
  get no Digest at all. But the filter reads the subscriber's local **hour**, and a half
  hour of offset does not move it out of one: a run at **15:00Z** is 20:30 in Kolkata and
  20:45 in Kathmandu — hour 20 either way, already inside the evening window. So a
  half-hour zone is served exactly like any other, by adding its hour.
  `lib/digest-schedule.test.ts` asserts both halves of that.

Supporting a new zone means adding the matching UTC hour(s) to the `cron:` list in
`.github/workflows/digest-cron.yml` — there is no fallback that covers them
automatically. That is the whole job, for whole-hour and half-hour zones alike; the window
logic in `lib/digest-schedule.ts` never needs to change.

A device on a zone this schedule misses is told so in the Trip's **Settings → Digest**
panel, which judges the stored zone against these same hours via `servedSlotsForZone`.
There is still nothing in the cron logs — the run considers the device and simply matches
no window — so the panel is the only place it surfaces.

**Set all four VAPID variables in Vercel *before* the first deploy** —
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and
`NEXT_PUBLIC_VAPID_PUBLIC_KEY` (step 4's table). `NEXT_PUBLIC_*` values are inlined into
the client bundle **at build time**, so adding `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in the
dashboard after a deploy does nothing until you redeploy: the Enable button keeps
reporting that notifications need setup even though the server-side keys are present.

**The `CronHeartbeat` table must exist before this route runs.** The
`20260920000000_cron_heartbeat` migration adds it — a single row, stamped with
`lastRunAt` on every authorized cron hit whether or not a Digest was actually
sent, so the Account page can tell a genuinely quiet week apart from a
dispatcher that has stopped running at all (a `DigestDispatch` row only exists
when something was sent, so it cannot answer that question). Apply this
migration in the same deploy as the rest of the schema; there is nothing
route-specific to configure beyond that. Until the first authorized cron hit
lands against the deployed table — including on a brand-new deployment where
no row has ever been written — the Account page reads it as "never run",
which is correct and expected, not a bug to chase.

**Purge trips cron.** `.github/workflows/purge-trips-cron.yml` hits
`/api/cron/purge-trips` once a day (`17 3 * * *`) to hard-delete Trips that
have sat in Recently deleted past their 30-day Restore window (ADR 0067). It
reuses the same `CRON_SECRET` Secret and `APP_URL` Variable as the Digest
cron above — there is nothing new to set.

## 5b. Database backups — who can download the dump

`.github/workflows/db-backup.yml` runs a daily `pg_dump` of the production
Neon database and uploads it as a **GitHub Actions artifact** with 30-day
retention. Recorded here because the access model is not obvious from the
workflow file: **who can download an Actions artifact is exactly who can read
the repository.** There is no separate artifact permission.

The repository was **public until 2026-09-23** and is now **private**.

What a dump contains, so the exposure is stated rather than inferred:

- **Bearer tokens** — `ShareLink.token`, `CalendarFeed.token`, `Invite.token`,
  `GlobeInvite.token`, `Account.access_token` / `refresh_token` / `id_token`,
  and `PushSubscription.p256dh` / `auth`. The two token columns this list
  deliberately omits are `Session.sessionToken` and `VerificationToken.token`:
  both tables are the old Auth.js ones (kept for one release, §4g), still
  empty in practice because nothing writes to them anymore, now that sign-in
  runs on Better Auth's own `AuthSession` and `AuthVerification` tables
  instead. They were considered, not overlooked.
- **All Traveller content** — every Trip, Stop, Accommodation, Cost, Note,
  Journal entry, Attachment row, Feedback note (including the user agent it
  records), Access request and error report.
- **CI secrets are NOT in it.** `AUTH_SECRET` is a Vercel environment
  variable and never reaches the database, so **session forgery from the dump
  alone is not possible**, and there is nothing to rotate on that account.

Two operational consequences of the repository being private:

- Going private does not un-publish artifacts that were downloadable while it
  was public. Existing `neon-backup-*` artifacts are their own item.
- A private repository on the **Free plan** drops to **2,000 Actions minutes**
  and **500 MB of artifact storage**. Thirty retained dumps could approach the
  storage cap; R2 is already configured and is the obvious alternative
  destination if it does.

### Outstanding operator actions

Recorded here because this is the only place they survive. Going private
closed the door; it did not undo what was already reachable through it.

1. **Delete the existing `neon-backup-*` artifacts.** GitHub → Actions → *DB
   backup* → each run → delete the artifact. Going private does not
   un-publish what was already downloadable while the repository was public.
2. **Rotate the bearer tokens that were in those dumps.** These are
   capability URLs — whoever holds one needs no account:
   - `ShareLink.token` — revoke and re-create each Share link from the Trip's
     Settings; the holders of the old URLs will need the new ones.
   - `CalendarFeed.token` — same, from Settings → Calendar feed; anyone
     subscribed re-subscribes to the new URL.
   - `Invite.token` — currently unused by any flow (ADR 0017 notes it is
     reserved for a future accept-by-link), so nothing depends on it, but it
     is in the dump.
   - `GlobeInvite.token` — same shape.
3. **Force a Google re-auth** so the stored `Account.access_token`,
   `refresh_token` and `id_token` are retired. TEEPEE never refreshes Google
   tokens (`strategy: "jwt"`, no token refresh path), so these grant nothing
   *in* TEEPEE — the exposure is against Google, not against this app.
4. **Consider moving the dump target off Actions artifacts entirely.** R2 is
   already configured and already holds attachments. This removes the whole
   class rather than leaving it depending on a repository setting that is
   invisible from the code — nobody reading this repository can tell whether
   it is public.

## 6. First sign-in

1. Open the deployed URL, sign in with Google.
2. Create your trip, then invite your partner by email on the trip's Settings page.
3. Your partner signs in with that email — Google, or a Sign-in link if docs/resendDeploy.md is done — and is auto-added.

### One-off: sweep orphaned costs (after the ADR 0039 deploy — done; archived)

Deletes before ADR 0039 orphaned Cost rows (owner gone, money still in the
budget). Run ONCE against prod after deploying the reliability round:

    npx tsx --conditions=react-server scripts/archive/sweep-orphaned-costs.ts            # dry run — review output
    npx tsx --conditions=react-server scripts/archive/sweep-orphaned-costs.ts --execute  # apply

Never-paid orphans are deleted; ever-paid orphans become "Other costs"
labelled "<label> (deleted)". Requires DATABASE_URL pointing at prod.

## Enabling AI (optional, paid): Booking import, suggestions, packing list

1. Before the deploy, check the reader against a real booking on your machine:
   `npx tsx --env-file=.env.local --conditions=react-server scripts/booking-import-smoke.ts ~/Downloads/booking.pdf`
   (prints the Proposals it found and the cost; never the document).
2. Only add the key to Production after `feat/ai-booking-importer` is merged: on an
   older `main`, a redeploy with the key set would switch on the old paste parser
   this branch replaced.
3. In Vercel → Project → Settings → Environment Variables (Production, `main`) add
   `ANTHROPIC_API_KEY`. Optionally set `AI_MODEL` (default `claude-haiku-5-5`;
   `claude-sonnet-5-5` or `claude-opus-5-5` if reading quality disappoints; prices
   are in `lib/ai-pricing.ts`, and a model with no price there still works but
   logs an ErrorReport and records no cost).
4. Set a monthly spend limit on the Anthropic workspace (Console → Limits). A
   Booking import costs about US$0.001 on Haiku 5.5 (measured 2026-10-14: ~4.3K
   input / 1.7K output tokens for a two-flight-plus-stay email).
5. Redeploy `main`. Env vars only reach a new deployment.
6. This switches on everything behind the key at once: **Import a booking** on the
   Plan header, and the dormant activity suggestions (Wishlist) and packing-list
   draft (Checklists). See TC-01.
7. Right after the deploy, do one real PDF import yourself: open a Trip's Plan →
   Import a booking → drop a PDF ticket. Check the Proposals, confirm one, and
   check the PDF is attached to it. Then check `/admin` shows no new ErrorReport
   and that an `AiUsage` row was written with an `estimatedCostMicroUsd`.
8. Check the Plan page's functions allow 60 s: the Plan page exports
   `maxDuration = 60` because a Booking import has been measured at up to ~20 s,
   and Hobby's default limit without Fluid compute is 10 s (a cut-off import shows
   "busy, Try again" after a paid call and writes no `AiUsage` row). In Vercel →
   Project → Settings → Functions, keep **Fluid compute** on and check the Max
   Duration is not capped below 60 s; then make sure the step-7 real import
   completes rather than ending in "busy".

## Enabling Reviews (optional, paid)

Reviews (spec 2026-10-17 R8–R12) run on the same `ANTHROPIC_API_KEY` as the
rest of the AI features. Nobody sees a Review option until an Admin sets
their Review permission to Limited or Unlimited on `/admin`; the migration
sets Cam and Xanni to Unlimited.

**Hard gate: do not deploy Branch 3 (`feat/trip-review`) until the smoke run
below prints `PASS` for BOTH Standard and Deep.** A Review sends a strict
client tool (`submit_review`, `strict: true`) in the same request as web
search, whose results carry citations. That pairing has not been verified
against the live API. The unit tests mock the SDK, so the smoke run is the
only proof that the request shape is accepted.

If the API refuses the pairing with a 400 whose message mentions citations
or strict mode, `callReviewModel` re-sends that request once with `strict`
removed from `submit_review` (`STRICT_REFUSAL` in `lib/review/call.ts`). The
reply is still checked Finding by Finding by `parseReviewOutput`, so a bad
Finding is dropped and a bad reply ends "unreadable". A citations conflict
therefore heals itself, at the cost of one refused (unbilled) request per
run. The gate stays: the smoke run is still the only proof that one of the
two paths is accepted.

1. Before the deploy, run both kinds on your machine, with the same
   `REVIEW_MODEL_STANDARD` / `REVIEW_MODEL_DEEP` values Production will use
   (or none, for the defaults):
   `ANTHROPIC_API_KEY=… npx tsx --conditions=react-server scripts/review-smoke.ts standard`
   and the same with `deep`. Each prints the model, time, searches, cost,
   which request path ran, and the Findings it would store, then `PASS` or
   `FAIL` (it exits 1 on a `FAIL`). For a real Trip, save a `get_trip_plan`
   result from your Claude connection to a file and pass it as the second
   argument. Check that a run finishes well inside 270 s: the job stops
   itself there ("This Review took too long and stopped.").
   - **`Request path: strict submit_review`** with `PASS`: the strict tool and
     citations work together. Nothing else to do.
   - **`Request path: FALLBACK`** with `PASS`: the API refused strict beside
     citations, and the non-strict retry worked. Deployable: every Review
     takes the same path. Worth noting, since the schema is then enforced
     only by our own zod check, not by the API.
   - **`Outcome: api_error (HTTP 400: …citations…)`** after `FALLBACK`: the
     retry without strict was refused too. Do not deploy; it needs a code
     change on the branch (likely a different structured-output approach).
   - Any other 400 names the parameter the API rejected. Also a no-deploy.
   - `busy` (429/5xx): try again in a few minutes. `timeout`: the run took
     over 270 s; try again, and if it repeats, the model is too slow for the
     platform limit. `unreadable`: Claude ended without a usable
     `submit_review` call; run it again, and do not deploy if it repeats.
2. Optional settings, Production: `REVIEW_MODEL_STANDARD` (default
   `claude-sonnet-5`, $2/$10 per MTok) and `REVIEW_MODEL_DEEP` (default
   `claude-opus-5`, $5/$25 per MTok). Web searches cost $10 per 1,000 on top
   (up to about 15 a request). A model with no price in `lib/ai-pricing.ts`
   still works but records no cost and logs an ErrorReport. Changing either
   model after the gate means running the smoke run again for that kind.
3. In Vercel → Project → Settings → Functions, keep **Fluid compute** on and
   the Max Duration at 300 s. The Reviews page and `/api/mcp` both export
   `maxDuration = 300`, because the Review runs after the response
   (`after()`), only for as long as that allows. A run cut off by the
   platform stays "Reviewing…" until it is 6 minutes old
   (`REVIEW_STALE_AFTER_MS`), then counts as failed and no longer blocks the
   Trip.
4. After the deploy, start one Standard Review on a real Trip. Check that the
   tab shows "Reviewing… (started by …)" and then the Findings, that `/admin`
   shows no new ErrorReport, and that an `AiUsage` row with an
   `estimatedCostMicroUsd` is linked from the Review (`Review.aiUsageId`).
