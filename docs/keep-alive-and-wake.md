# NIVRA — keep-alive + wake-on-demand (fallback while the Cloudflare Worker is not live)

Last updated: 2026-12-26. The live demo is **only** on the Boxd machine:
**https://nivra-virtax.boxd.sh** (machine `nivra-virtax`, Frankfurt, 16 vCPU / 32 GB).
Its database is Supabase project NIVRA (`kdjttacixjmdlnblotsr`, eu-west-1) since
2026-12-26 — the Boxd machine's `/root/NIVRA/.env` points at the Supabase session
pooler. The artifact store on Boxd is still the local filesystem; the
Supabase S3 artifact store is pending S3 keys (see below).

## Why this exists

The Boxd machine hibernates after 4 hours idle (`hibernate_after=14400`), and the
app stack is held up by four supervisor processes running in this VM
(`run-nested-qemu.py`, `run-postgres.py`, `run-nivra-web.py`,
`run-nivra-worker.py` in `~/workspace/nivra-virtax/`, started with
`.venv-boxd/bin/python` and `GRPC_DEFAULT_SSL_ROOTS_FILE_PATH` /
`SSL_CERT_FILE` set to `/run/hatch/egress-tls/ca-bundle.pem`). If this VM
restarts or the session ends, the supervisors die and the site goes 502 even
though the machine is awake. The Cloudflare Worker deployment that would make
part of the stack permanent is **blocked** (see "Cloudflare blocker" below), so
this keep-alive is what keeps the demo up until then.

## Keep-alive (automatic — already running)

- A cron job `nivra-keep-alive` runs every 30 minutes (Workstream F) and
  executes `~/workspace/nivra-virtax/keep-alive.py` with the Boxd venv Python.
  The script wakes the machine if asleep/hibernated, restarts any missing
  stack supervisor via `start-supervisors.sh`, polls the site for up to 10
  minutes, and logs to `logs/keep-alive.log`. Each curl of the site also
  counts as activity against the 4h hibernate timer.
- Check it: `tail logs/keep-alive.log`; the site should answer 200 at
  https://nivra-virtax.boxd.sh/ and `/api/v1/projects` should list the
  Orderbook project with 5 executions.

## Wake-on-demand (manual)

If the site is down, in order:

1. Check the machine: `.venv-boxd/bin/python
   ~/workspace/custom-connectors/custom.boxd/bin/boxd_cli.py machines get
   nivra-virtax` (with the two `GRPC_*`/`SSL_CERT_FILE` env vars set — see the
   supervisors). If `hibernated_at` is set, wake it: the Boxd SDK has
   `machines.wake("nivra-virtax")`.
2. Restart the four supervisors (from `~/workspace/nivra-virtax/`):
   `nohup .venv-boxd/bin/python run-<name>.py >> logs/run-<name>.log 2>&1 &`
   for `run-nested-qemu`, `run-postgres`, `run-nivra-web`, `run-nivra-worker`.
   Order matters only loosely: QEMU (nested Virtax VM) first, then Postgres,
   then web, then worker. The nested VM takes ~1–2 min to reach its login
   prompt (check `tail /root/nested/serial.log` on the machine).
3. Verify: `curl -s -o /dev/null -w "%{http_code}" https://nivra-virtax.boxd.sh/`
   → 200, and `/api/v1/projects` lists Orderbook.
4. If the web/worker supervisors are already running but the site is 502,
   they are usually stuck on a dead stream: kill just those two PIDs and start
   them again. Do **not** kill the QEMU supervisor unless the Virtax ports
   (2222/7400/7480 on the machine) are dead — killing its stream can stop the
   nested VM.

## Cloudflare blocker (why the Worker is not live)

`npm run cf:build` works and `npx wrangler deploy --dry-run` bundles cleanly
(8.1 MB worker + 44 asset files, 1.3 MB). The upload itself is blocked on
authentication, three ways:

1. `wrangler deploy` needs a login: `npx wrangler login` needs a browser
   (not available in this VM), and the connected Cloudflare account is OAuth —
   it cannot mint API tokens (`GET /user/tokens/permission_groups` → 403,
   "No OAuth scope covers this endpoint... Connect with an API token that has
   API Tokens Write/Read").
2. Deploying through the Cloudflare API via the `cloudflare execute` tool is
   also blocked: the sandbox has no filesystem access, and its `fetch()` is
   restricted to the Cloudflare API only ("code in execute reaches only the
   Cloudflare API at https://api.cloudflare.com/client/v4"). The 8.3 MB
   bundled worker + 1.3 MB of assets cannot be transported into it.
3. Unblock path: in the Cloudflare dashboard (My Profile → API Tokens →
   Create Token → "Edit Cloudflare Workers" template), create an API token,
   register it for wrangler (`CLOUDFLARE_API_TOKEN`), then from
   `~/workspace/nivra-virtax/NIVRA/` run `npm run cf:deploy`. The build,
   `wrangler.jsonc` vars (S3 endpoint/region/bucket, `NIVRA_DB_POOL=4`,
   `NIVRA_URL=https://nivra.timioni1490.workers.dev`, `NIVRA_DEMO_OPEN=1`,
   `NIVRA_SIGNUPS=open`) and the Supabase data are all ready. Worker secrets
   still to set at deploy time: `DATABASE_URL` (Supabase session pooler,
   `aws-1-eu-west-1.pooler.supabase.com:5432` — **not** `aws-0`; the project
   lives on `aws-1`, confirmed via the Management API pooler config),
   `NIVRA_SECRET` (same value as the Boxd machine's `/root/NIVRA/.env` — the
   migrated data is encrypted with it), `S3_ACCESS_KEY_ID`,
   `S3_SECRET_ACCESS_KEY` (once the S3 keys exist, below).

## Supabase blockers (dashboard steps, need a browser)

- **S3 access keys — still missing.** The Management API cannot create them.
  In the Supabase dashboard: project NIVRA → **Storage → S3 Configuration**
  (or Settings → Storage → S3 Access Keys) → **New access key** (scope it to
  the `nivra-artifacts` bucket if asked) → copy the Access Key ID and Secret
  Access Key (secret shown once). Then set them as Worker secrets
  (`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) and flip the Boxd machine's
  `/root/NIVRA/.env` from `NIVRA_ARTIFACT_STORE=fs` to `s3` with the same
  `S3_ENDPOINT`/`S3_REGION`/`S3_BUCKET`, and restart the Boxd web/worker.
  Until then, artifact uploads/downloads on the Worker will fail; the
  Orderbook project/execution lists do not need them.
- **DB password — done via API on 2026-12-26** (Management API
  `PATCH /v1/projects/{ref}/database/password`, HTTP 200). The new password is
  in `~/workspace/nivra-virtax/.supabase-db-password` (0600). If it is ever
  lost again: Supabase dashboard → project NIVRA → **Database → Settings →
  Database access → Password access → Reset database password**.

## Current state (2026-12-26 evening)

- Boxd site: 200, serving the Orderbook project + 5 executions from Supabase
  (verified with a marker row inserted directly into Supabase and seen in the
  site's API, then removed).
- Supabase: 28 tables migrated (`001_init.sql`), 1,092 rows seeded from the
  Boxd Postgres dump (2 projects, 5 executions, 1 user, 1 org, 113 artifact
  rows, 53 jobs, 429 execution logs). `schema_migrations` records `001_init.sql`.
- Boxd worker + reconciler: running against the same Supabase DB; Virtax
  cluster stays in the nested VM on Boxd (ports 2222/7400/7480).
- Cloudflare Worker `nivra` (`https://nivra.timioni1490.workers.dev`): **not
  deployed** — blocked as above. `NIVRA_URL` therefore stays
  `https://nivra-virtax.boxd.sh` everywhere until the Worker is live.
