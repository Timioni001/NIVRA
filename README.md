# NIVRA

**Forkable execution infrastructure for autonomous AI agents and software engineering workloads, built on [Virtax](https://virtax.dev).**

*Prepare once. Fork instantly. Execute independently. Reproduce everything.*

Built for the **Virtax Holiday Hackathon 2026** (21 December 2026 – 2 January 2027). **Everything in this repository was built during the hackathon** — see [What was built during the hackathon](#what-was-built-during-the-hackathon).

> **Try it now — no account needed:** [https://nivra-virtax.boxd.sh](https://nivra-virtax.boxd.sh)
>
> The live demo runs in demo mode: anyone who opens it plays around as the Demo Org's owner — create projects, fork machines, run executions, no sign-in. Demo video (2:40): [`video/demo/demo.mp4`](video/demo/demo.mp4) — also see [the demo](#signature-demo-one-task-four-machines) below.

---

## In 30 seconds

Every coding agent today gets a fresh machine and a fresh setup. Four ideas to fix one slow job means four machines, four setups, and one attempt can corrupt the next. NIVRA removes that cost:

1. **Prepare once** — build one Linux environment from a template (an OCI image, files, and setup commands) and capture it as a Virtax **point**: a snapshot of the machine, its disk, and its memory, taken in under a second.
2. **Fork instantly** — fork as many independent machines as you need from that one point. Each branch gets its own copy-on-write disk, private network, and memory state.
3. **Run agents in parallel** — each branch runs its own coding agent in its own microVM. Branches cannot see or break each other.
4. **Reproduce everything** — every branch ends in a **checkpoint**: the frozen machine state, its test results, logs, patch, and files. Restore a checkpoint and its tests run again, byte for byte.

The proof, measured live on a real Virtax cluster: one slow nightly job, four branches forked from one point — recommendation time 10.5 → 0.7 ms, export peak memory 580 → 1.4 KB, report queries 2127 → 1, report time 45.8 → 1.1 ms — and all four branches passed 6 of 6 tests. See [the results](#signature-demo-one-task-four-machines).

![NIVRA landing page — “Fork compute. Multiply intelligence.”](docs/images/01-landing.png)

*The landing page, with the recorded Orderbook run. The 518.4 → 44.4 ms panel is a recorded run from 25 December 2026 on a one-worker software-emulated cluster (slower than bare-metal KVM); the numbers in this README come from the live run below, not from that panel.*

---

## What was built during the hackathon

**All of NIVRA was built between 21 December 2026 and 2 January 2027 for the Virtax Holiday Hackathon 2026.** Nothing in this repository predates the hackathon.

**Team:** Timi labs

What was built, in one place:

- **The product itself** — the Next.js 16 web app and REST API (`/api/v1`), the durable PostgreSQL-backed worker and reconciler, the Virtax adapter (`src/virtax/adapter.ts`), the template engine, the fork/checkpoint/lineage system, the SDK (`@nivra/sdk`) and CLI (`@nivra/cli`), and the full test suite.
- **The Virtax integration** — every Virtax call (network, disk, machine, point capture, fork, cleanup) against Virtax 0.1.21, running on a real cluster with KVM (see [Running on Virtax](#running-on-virtax)).
- **The Orderbook signature demo** (`demo/`) — a real SQLite order-report app with unit tests and benchmarks, four rule-based demo engineers, and the filmed run whose numbers are quoted in this README.
- **The Logscan second demo workload** (`demo/app-logscan/`, `demo/run-logscan.ts`) — a second, different sample app (a slow access-log analyser) proving NIVRA generalises beyond Orderbook: same fork → branches → checkpoint flow, same four playbooks, run live on 26 December 2026 (see [Second workload: Logscan](#second-workload-logscan)).
- **The live demo deployment** — the public build at https://nivra-virtax.boxd.sh, including the no-sign-in demo mode (`NIVRA_DEMO_OPEN=1`).
- **The demo video** (`video/demo/`) — a 2:40 walkthrough filmed entirely on the live product, with script, captions, and report.
- **This README and its images** — every screenshot is the real product; every chart uses the real measured numbers.

---

## How it works

### The idea, in plain language

A **template** is a recipe: a container image, some files, and setup commands (for example, `python3 seed.py`, then `python3 -m unittest`). NIVRA boots a machine from the recipe, runs the setup, and captures the finished environment as a **point** — a Virtax snapshot of machine, disk, and memory.

An **execution** is one task applied to a template. It **forks** the point into several **branches**, one per idea. Each branch is its own microVM: its own disk copy, its own network, its own memory. An agent works in each branch, and when it finishes, the branch is frozen as a **checkpoint**. Checkpoints can be **restored** as working environments or **forked** again. The **lineage graph** records every branch from fork to checkpoint, with its result, logs, patch, and files.

Two things this design buys you:

- **Isolation that is real, not promised.** Branches are separate microVMs, so a bad `rm -rf` or a broken dependency in one branch cannot touch another — or the template.
- **Reproduction instead of recollection.** A checkpoint is the machine itself, frozen. Restoring it and re-running its tests gives the same result — the demo's restored branch re-ran 6 tests in 0.189 s, all passing — instead of a log file you hope describes what happened.

### Architecture

![NIVRA architecture: you → NIVRA web app and worker → Virtax cluster](docs/images/architecture.png)

The web/API control plane and the background worker are separated from virtualization. Guest workloads never execute on the control-plane host. The worker talks to Virtax over its API (port 7400) and does the creating, capturing, and forking; the web app never touches a guest machine directly.

```text
app/                  Next.js 16 App Router pages and /api/v1/[...path] route handler
components/           Monochrome + amber UI components, shell, landing, docs, and screens
packages/sdk/         @nivra/sdk — typed client used by the web app, CLI, and demo
packages/cli/         @nivra/cli — command-line interface (npx nivra)
src/
  api/                REST router, Zod schemas, auth, rate limiting, idempotency keys
  control/            Auth, RBAC, projects, secrets, quotas, cluster settings, reads
  engine/             Durable worker loop, branch runner, log writer, collector, reconciler
  virtax/             Single adapter around the official `virtax` TypeScript SDK (v0.1.20)
  agents/             Command, external, model-provider (host-side), and demo engineer adapters
  guest/runner.sh     Detached guest runner with offset-resumable logs and exit tracking
  storage/            Artifact store abstraction (local filesystem or S3-compatible)
  db/                 PostgreSQL connection and SQL migrations
demo/                 Signature 4-branch Orderbook demo and sample SQLite application, plus the Logscan second workload
tests/                Unit, Virtax adapter, access/auth, engine, real-cluster, and E2E tests
```

### Virtax lifecycle mapping

All Virtax calls live in [`src/virtax/adapter.ts`](src/virtax/adapter.ts). Every resource created carries `nivra-op` (idempotency key) and `nivra-org` labels so retries after crashes or unknown outcomes look up existing resources before creating duplicates:

1. **Network** (`network.create`) and **boot disk** (`disk.fromImage`) are created and awaited.
2. **Machine** (`machine.create`) boots from the OCI disk with deny-by-default egress rules enforced outside the guest.
3. **Point capture** (`machine.capture`) captures memory, CPUs, devices, and disks; NIVRA polls until `point.ready`.
4. **Fork** copies the point's frozen boot disk (`disk.copy`), creates a private network, and boots a new machine from the point (`image.point`).
5. **Cleanup** removes orphaned machines, points, disks, and networks strictly scoped to `nivra-org`.

### Running on Virtax

Virtax needs a Linux server, x86-64 or arm64, with KVM and kernel `>= 6.17`. One server is enough — the demo cluster is a single node running control, worker, and ingress side by side.

An honest note on the live demo's setup: the demo machine is a Boxd VM whose host kernel is `6.18.0-boxd6`, and the Virtax host module cannot be built for that kernel (its configuration is not shipped; see [boxd-sh/virtax #2049](https://github.com/boxd-sh/virtax/issues/2049)). So Virtax **0.1.21 runs inside a nested Ubuntu 24.04 VM (kernel `6.17.0-42-generic`, `/dev/kvm` present, 8 vCPU / 15 GiB)** on that machine, with nested KVM enabled. It is a real Virtax cluster — control, worker, and ingress nodes all alive, real microVMs, real points — just one layer deeper than a bare-metal install. No Virtax licence key is used; none is needed (a hackathon entry is not commercial use, and a cluster runs without one).

---

## Signature demo: one task, four machines

`demo/` contains **Orderbook**, a small SQLite order-report app with real unit tests and benchmarks (`recommend.py`, `export.py`, `report.py`, and profiling). The demo builds one template, captures a single Virtax point, forks four concurrent branches from it, runs four distinct rule-based demo engineers (no paid AI API key required), collects diffs/tests/metrics, and restores a branch checkpoint.

```bash
NIVRA_API_KEY=nvk_... npm run demo
```

The task: *"The nightly order job is slow. Make it cheaper to run without changing what it returns."*

### The run

Filmed live on 25 December 2026 against the real Virtax cluster — execution `exe_1maqr0wtr2a9arqc9bgt6cvsn`, 49.0 s from submission to all four branches complete. Template build first: machine boot 6.06 s, setup 2.29 s, point capture 562 ms.

| Branch | Idea | Measured result | Improvement |
| --- | --- | --- | --- |
| **A — Better algorithm** | `similar_pairs` rewritten | Recommendation time **10.5 → 0.7 ms** | 15× |
| **B — Less memory** | `export_csv` rewritten | Export peak memory **580 → 1.4 KB** | 414× |
| **C — Fewer queries** | `revenue_by_customer` rewritten | Report queries **2127 → 1** | 2,127× |
| **D — Profile first** | `revenue_by_customer` rewritten | Report time **45.8 → 1.1 ms** | 42× |

All four branches passed **6 of 6 tests**. The branch A checkpoint was then restored as a fresh environment and its tests re-run: **"Ran 6 tests in 0.189s — OK"**.

![Orderbook demo results — before vs after for all four branches](docs/images/orderbook-results.png)

*Chart drawn from the measured values above (log scale; each branch measures a different thing). Improvement is before ÷ after.*

![Execution page — the lineage graph: orderbook v1 forked into branches A–D, all completed, 6 of 6 tests pass](docs/images/05-execution.png)

*The execution page for the filmed run: the lineage graph from the captured point to the four branches, and branch A's measured result underneath.*

![Checkpoint detail — a frozen branch, with its Virtax point, source machine, and capture time](docs/images/09-checkpoint-detail.png)

*A branch checkpoint: what reproduces it (Virtax point ID, source machine, template, image), captured in 559 ms, ready to restore or fork. The demo run produced 17 such checkpoints.*

### Second workload: Logscan

One demo could be a special case. Logscan (`demo/app-logscan/`, run with `npm run demo:logscan`) is a second, different sample app — a slow access-log analyser with 20,000 lines of log, three jobs, and six tests — put through the same flow: one template (`logscan v1`), one task, four concurrent branches, same four rule-based demo engineer playbooks (the engineer detects which sample app it is in and applies that app's fix). Full write-up: [`demo/second-workload.md`](demo/second-workload.md).

Run live on 26 December 2026 against the real Virtax cluster — execution [`exe_1masm9wgdcczgfsafhd3cqsmc`](https://nivra-virtax.boxd.sh/app/executions/exe_1masm9wgdcczgfsafhd3cqsmc), 21.6 s from submission to all four branches complete. Template build first: machine boot 6.0 s, setup 4.4 s, point capture 0.6 s.

| Branch | Idea | Measured result | Improvement |
| --- | --- | --- | --- |
| **A — Better algorithm** | `top_paths` rewritten | Top paths **985.4 → 25.2 ms** | 39× |
| **B — Less memory** | `write_report` rewritten | Report peak memory **5351.2 → 21.7 KB** | 247× |
| **C — Fewer reads** | `count_by_code` rewritten | Count by code **135.5 → 25.4 ms** | 5.3× |
| **D — Profile first** | `top_paths` rewritten | Top paths **989.2 → 24.7 ms** | 40× |

All four branches passed **6 of 6 tests**. The branch A checkpoint was then restored as a fresh environment and its tests re-run: **"Ran 6 tests in 0.854s — OK"**.

The landing page preview uses a recorded run stored in [`lib/recorded-run.json`](lib/recorded-run.json) with its exact date and environment noted alongside the numbers (it was recorded on a one-worker software-emulated cluster, so timings are longer than bare-metal KVM hardware).

---

## A tour of the product

Everything below is the real product at https://nivra-virtax.boxd.sh, screenshotted live on 26 December 2026.

### Overview — the cluster, at a glance

![Overview — Virtax connected, 1 worker, 8 CPUs, 16 GB; latest executions and machine time](docs/images/02-overview.png)

The Overview shows the connected Virtax cluster (1 worker, 8 CPUs, 16 GB of memory), machines running, branches at work, environments ready, checkpoints, the latest executions, what happened recently, and machine time.

### Projects and templates

![Projects — Orderbook, with 4 executions](docs/images/03-projects.png)

A project keeps its machines, secrets, and network rules apart from the others. (The archived `revert-check` row is a leftover from testing the sign-in removal; it is archived and does nothing.)

![Template detail — orderbook v1: setup commands, build timings, “Ran 6 tests in 0.128s”](docs/images/04-template-detail.png)

A template version shows its setup commands, image, size, and measured build timings — boot 6.06 s, setup 2.29 s, point capture 562 ms — and the setup output, including the passing tests.

### Checkpoints and settings

![Checkpoints — 17 frozen branches, each with its capture time](docs/images/07-checkpoints.png)

Every branch ends as a checkpoint, frozen in 344–899 ms, ready to restore or fork.

![Settings → Virtax — the cluster is CONNECTED: 1 worker, 8 CPUs, 16 GB, 4.7 GB of 40 GB storage](docs/images/08-settings.png)

Settings covers the Virtax connection (address, workers, CPUs, memory, storage), members, API keys, models, limits, and the audit log. The cluster address here (`127.0.0.1`) is the demo deployment's own connection; your own deployment points it at your cluster under **Settings → Virtax**.

---

## Try the live demo

Open [https://nivra-virtax.boxd.sh](https://nivra-virtax.boxd.sh). There is no sign-in: you land as the Demo Org's owner and can play around — create a project, fork a machine, submit an execution, restore a checkpoint. The Orderbook project and its four completed executions are already there to explore.

Two honest caveats:

- **The demo machine sleeps.** It is a Boxd machine that hibernates after 4 hours idle; the first visit after a sleep takes a while to wake, and the demo stack restarts with it. If the link does not answer immediately, try again in a minute. A keep-alive checks the site every 30 minutes and restarts the stack when it is down — see the [operations runbook](docs/ops.md) for the full picture (architecture, wake/restart steps, and what to do when the site is down).
- **Guests can change everything.** Demo mode gives every visitor owner access, so the demo data can be edited or deleted by anyone. The Orderbook run can always be rebuilt with `npm run demo`.

---

## Quick start

### Requirements

- **Node.js** `>= 22.18`
- **PostgreSQL** (16+ tested)
- **Virtax cluster** (Linux x86-64 or arm64 with KVM and kernel `>= 6.17`) for real VM provisioning. Without a connected cluster, NIVRA runs cleanly in disconnected mode and surfaces connection status in the UI and API rather than faking VM operations.

### Run it locally

```bash
npm ci
cp .env.example .env
# Fill in DATABASE_URL and NIVRA_SECRET (generate with: openssl rand -base64 32)
npm run migrate
npm run build

# Terminal 1: web app and REST API
npm start

# Terminal 2: durable job worker and reconciler
npm run worker
```

Open `http://localhost:3000`, create an account, and connect your Virtax cluster under **Settings → Virtax**.

For hosted deployment via web dashboards (**Supabase + Cloudflare Workers + Railway worker**), see [`docs/deploy.md`](docs/deploy.md). Note that the live demo at https://nivra-virtax.boxd.sh is **not** deployed that way: it runs on a single Boxd machine with its database on Supabase (project NIVRA, session pooler) and the filesystem artifact store — the Supabase/Cloudflare/Railway route is a second, documented way to run the same code. The Cloudflare Worker deployment is not live yet (see `../keep-alive-and-wake.md` for the blocker).

### Demo mode (no sign-in)

Set `NIVRA_DEMO_OPEN=1` in `.env` to remove the sign-in wall: everyone who opens the app plays around as the Demo Org's owner, with no account needed — create, fork, run, edit, and delete all work. Leave it unset (or `0`) for normal sign-in. Revert by unsetting it and restarting the web app. This is how the live demo is configured; it is **not** the default.

### Environment variables

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `NIVRA_SECRET` | 32 random bytes (base64) used to encrypt stored Virtax keys, project secrets, and model keys |
| `NIVRA_URL` | Public URL used for origin checks, links, and cookies |
| `NIVRA_ARTIFACT_STORE` | `fs` (default) or `s3` |
| `NIVRA_ARTIFACT_DIR` | Directory for collected artifacts when using `fs` (default `.data/artifacts`) |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Required when `NIVRA_ARTIFACT_STORE=s3` |
| `VIRTAX_API`, `VIRTAX_API_KEY` | Optional shared cluster for all organizations (otherwise configure per-org in Settings) |
| `NIVRA_WORKER_CONCURRENCY` | Max concurrent jobs per worker process (default `8`) |
| `NIVRA_SIGNUPS` | `open` (default) or `closed` |
| `NIVRA_DB_POOL` | PostgreSQL pool size (default `12`; use `4` on Cloudflare Workers, `6` on Railway) |
| `NIVRA_LOG_LEVEL` | `debug`, `info` (default), `warn`, or `error` |
| `NIVRA_SETUP_TIMEOUT_S` | Timeout for template setup commands (default `1800`) |
| `NIVRA_READY_TIMEOUT_MS` | How long to wait for a machine to be ready (default 10 minutes) |
| `NIVRA_VIRTAX_CALL_TIMEOUT_MS` | Timeout per Virtax API call (default `60_000`) |
| `NIVRA_DEMO_OPEN` | Set to `1` to remove the sign-in wall (demo mode, see above) |

> **Supabase pooler note:** if you use Supabase, use the **Session pooler** connection string (port `5432`). Do **not** use the Transaction pooler (port `6543`) — the reconciler uses `pg_try_advisory_lock` and `postgres.js` prepared statements, which require session-level connections.

---

## API, SDK, and CLI

### REST API (`/api/v1`)

Versioned, with Zod schemas, auth on every route except the documented open ones, rate limiting, and idempotency keys on `POST` (send `Idempotency-Key` to make a write safe to retry).

| Area | Endpoints |
| --- | --- |
| Auth & identity | `POST /auth/sign-up`, `POST /auth/sign-in`, `POST /auth/sign-out`, `GET /me` |
| API keys, members, invitations | `GET/POST /api-keys`, `DELETE /api-keys/:id`, `GET /members`, `PATCH/DELETE /members/:id`, `POST /invitations`, `POST /invitations/accept` |
| Cluster & model providers | `GET/DELETE /virtax`, `GET/POST/DELETE /model-providers` |
| Projects | `GET/POST /projects`, `GET/PATCH /projects/:id`, project secrets, network policies |
| Environments | `GET/POST /environments`, `GET/DELETE /environments/:id`, `POST /environments/:id/exec` |
| Templates | `GET/POST /templates`, `GET/DELETE /templates/:id` |
| Checkpoints | `GET/POST /checkpoints`, `GET/DELETE /checkpoints/:id` |
| Forks | `GET/POST /forks`, `GET /forks/:id` |
| Executions & branches | `GET/POST /executions`, `GET /executions/:id`, `POST /executions/:id/cancel`, `POST /executions/:id/rerun`, `GET /branches/:id`, `POST /branches/:id/cancel`, `GET /branches/:id/logs` (SSE, offset-resumable) |
| Artifacts, usage, events | `GET /artifacts`, `GET /artifacts/:id/content`, `GET /usage`, `GET /overview`, `GET /events`, `GET /audit-events` |
| Health | `GET /health` (open) |

Full route definitions live in [`src/api/router.ts`](src/api/router.ts); schemas in [`src/api/schemas.ts`](src/api/schemas.ts). The docs pages in the app (`/app/docs`, linked from the UI) describe the same surface for humans.

### SDK and CLI

The typed TypeScript SDK (`@nivra/sdk`, `packages/sdk/`) is what the web app, the CLI, and the demo all use — one client, three callers.

Create an API key in **Settings → API keys**, then:

```bash
npx nivra login --url http://localhost:3000
npx nivra project create Orderbook
npx nivra template create orderbook \
  --image docker.io/library/python:3.13-slim-bookworm \
  --upload demo/app \
  --setup "python3 seed.py" \
  --setup "python3 -m unittest" \
  --wait
npx nivra execution submit \
  --name "Speed up the nightly job" \
  --template TEMPLATE_ID \
  --branch "Tests=python3 -m unittest" \
  --branch "Bench=python3 bench.py" \
  --follow
```

Pass `--json` for machine-readable output. Exit code `3` indicates NIVRA succeeded but the workload itself failed.

### Agents

Executions run agents inside the guest microVMs. The built-in adapters are:

- **Shell commands** — run a command in a branch.
- **External agent CLIs** — bring your own coding agent binary.
- **Model providers (host-side)** — Anthropic Messages API and OpenAI-compatible APIs, called from the host worker so keys never enter guest machines.
- **Demo engineer** — a rule-based agent used by the Orderbook demo, so the demo needs no paid AI key.

---

## Security model

- **Tenant & project isolation**: Every record belongs to an organization; roles (`viewer`, `developer`, `admin`, `owner`) and optional project-scoped API keys are enforced on every route.
- **Closed network by default**: Machines have no egress unless explicitly permitted by a network policy (allowlists always append trailing IPv4/IPv6 deny rules because Virtax allows unmatched egress).
- **Secret separation**: Virtax keys, project secrets, and model provider keys are encrypted at rest with AES-256-GCM bound to their context. Virtax and model keys never enter guest machines. Project secrets are excluded from template setup so they are not persisted inside snapshots.
- **Safe artifacts**: Guest-generated bytes are always served with `Content-Type: application/octet-stream`, `Content-Disposition: attachment`, and `Content-Security-Policy: sandbox; default-src 'none'`.
- **Snapshot caution**: Virtax points include guest memory. Clear any sensitive in-memory values before capturing a checkpoint.
- **Demo mode is deliberately open**: with `NIVRA_DEMO_OPEN=1`, every visitor is the Demo Org's owner. Use it for demos and hackathons, never for private data.

---

## Testing & verification

```bash
docker compose up -d   # start the Postgres the tests need (see below)
npm test               # Unit, adapter, access/RBAC, and engine tests — 32 tests, all passing
npm run typecheck      # TypeScript check
npm run lint           # ESLint
npm run build          # Next.js production build
npx knip               # Unused files, exports, and dependencies
npm run test:e2e       # Playwright browser tests
```

`npm test` needs PostgreSQL: the harness creates a fresh throwaway database
per test file. `docker-compose.yml` provides it (user `nivra`, database
`nivra_test`, port 5432), so `docker compose up -d && npm test` is the
one-command setup. Without Docker, point the suite at any PostgreSQL 16+
with `TEST_DATABASE_URL` — see [docs/testing.md](docs/testing.md) for the
details and the expected outcome (verified 2026-12-26: 32 of 32 pass).

For real Virtax cluster verification (creates a base machine, captures a point, forks two concurrent machines, asserts filesystem/process isolation, verifies the point outlives the parent machine, and cleans up all resources):

```bash
VIRTAX_API=... VIRTAX_API_KEY=... npm run test:virtax
```

---

## UI & design system

The frontend uses a monochrome, high-contrast design system with amber dawn, halftone, and ASCII CSS art treatments: `Geist`, `Geist Mono`, and `Outfit` variable fonts, rounded pill navigation, responsive mobile bottom nav, command palette (`Ctrl/Cmd+K`), dark/light theme support, and accessible icon+label status badges.

---

## License

Apache-2.0
