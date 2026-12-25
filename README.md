# NIVRA

**Forkable execution infrastructure for autonomous AI agents and software engineering workloads, built on [Virtax](https://virtax.dev).**

*Prepare once. Fork instantly. Execute independently. Reproduce everything.*

Built for the **Virtax Holiday Hackathon 2026** (21 December 2026 – 2 January 2027).

---

## What NIVRA does

NIVRA sits between developers, coding agents, and real Virtax microVMs. Instead of booting and setting up a fresh machine for every agent attempt, you prepare one Linux environment, capture its complete memory and disk state as a Virtax **point**, and fork multiple independent machines from that exact instant.

- **Fork Engine**: Fork any prepared template, checkpoint, or running environment into multiple isolated branches. Each branch gets its own copy-on-write boot disk copy, private network, and memory state captured from the parent point.
- **Parallel Agent Execution**: Model-agnostic execution interface supporting shell commands, external agent CLIs, bring-your-own-key models (Anthropic Messages API and OpenAI-compatible APIs, called from the host worker so keys never enter guest machines), and a built-in rule-based demo engineer.
- **Template Engine**: Build reusable templates from any OCI container image with files and ordered setup commands. Templates wait until Virtax finishes capturing the point before marking a version ready. Project secrets are excluded during setup so they are never baked into snapshots.
- **Checkpoint & Reproduction**: Captures parent/child lineage, Virtax point IDs, template version, git commit (when present), environment config, and measured timings. Clearly distinguishes reproducible machine state from non-deterministic external effects (network services, wall clock, model outputs).
- **Durable Orchestrator**: PostgreSQL-backed job queue with lease-based recovery across worker restarts, guarded state transitions (`CREATED` → `QUEUED` → `PROVISIONING` → `READY` → `RUNNING` → `CHECKPOINTING` → `COMPLETED` / `FAILED` / `CANCELLED` / `TIMED_OUT` → `CLEANING` → `CLEANED`), retries from the original checkpoint, and automatic reconciliation of orphaned resources labelled by this installation.
- **Observatory & Artifacts**: Live execution lineage graph, phase timings, offset-resumable SSE log streaming, unified diff patch viewer, file artifact downloads (`Content-Disposition: attachment` with sandboxed CSP), CPU/memory/disk/network metrics, and side-by-side branch comparison.
- **Developer Surface**: Versioned REST API (`/api/v1`), typed TypeScript SDK (`@nivra/sdk`), and CLI (`@nivra/cli` / `npx nivra`).

---

## Architecture

The web/API control plane and background worker are separated from virtualization. Guest workloads never execute on the control-plane host.

```text
app/                  Next.js 16 App Router pages and /api/v1/[...path] route handler
components/           UI built on Canary Market's monochrome + amber design system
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
demo/                 Signature 4-branch Orderbook demo and sample SQLite application
tests/                Unit, Virtax adapter, access/auth, engine, real-cluster, and E2E tests
```

### Virtax lifecycle mapping

All Virtax calls live in [`src/virtax/adapter.ts`](src/virtax/adapter.ts). Every resource created carries `nivra-op` (idempotency key) and `nivra-org` labels so retries after crashes or unknown outcomes look up existing resources before creating duplicates:

1. **Network** (`network.create`) and **boot disk** (`disk.fromImage`) are created and awaited.
2. **Machine** (`machine.create`) boots from the OCI disk with deny-by-default egress rules enforced outside the guest.
3. **Point capture** (`machine.capture`) captures memory, CPUs, devices, and disks; NIVRA polls until `point.ready`.
4. **Fork** copies the point's frozen boot disk (`disk.copy`), creates a private network, and boots a new machine from the point (`image.point`).
5. **Cleanup** removes orphaned machines, points, disks, and networks strictly scoped to `nivra-org`.

---

## Requirements

- **Node.js** `>= 22.18`
- **PostgreSQL** (16+ tested)
- **Virtax cluster** (Linux x86-64 or arm64 with KVM and kernel `>= 6.17`) for real VM provisioning. Without a connected cluster, NIVRA runs cleanly in disconnected mode and surfaces connection status in the UI and API rather than faking VM operations.

---

## Quick start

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

For hosted deployment via web dashboards (**Supabase + Cloudflare R2 + Cloudflare Workers + Railway worker**), see [`docs/deploy.md`](docs/deploy.md).

### Environment variables

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `NIVRA_SECRET` | 32 random bytes (base64) used to encrypt stored Virtax keys, project secrets, and model keys |
| `NIVRA_URL` | Public URL used for origin checks, links, and cookies |
| `NIVRA_ARTIFACT_STORE` | `fs` (default) or `s3` |
| `NIVRA_ARTIFACT_DIR` | Directory for collected artifacts when using `fs` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Required when `NIVRA_ARTIFACT_STORE=s3` |
| `VIRTAX_API`, `VIRTAX_API_KEY` | Optional shared cluster for all organizations (otherwise configure per-org in Settings) |
| `NIVRA_WORKER_CONCURRENCY` | Max concurrent jobs per worker process (default `8`) |
| `NIVRA_SIGNUPS` | `open` (default) or `closed` |

---

## Signature demo: One task, four machines

`demo/` contains **Orderbook**, a small SQLite order report app with real unit tests and benchmarks (`recommend.py`, `export.py`, `report.py`, and profiling). The demo builds one template, captures a single Virtax point, forks four concurrent branches from it, runs four distinct rule-based demo engineers (no paid AI API key required), collects diffs/tests/metrics, and restores a branch checkpoint:

```bash
NIVRA_API_KEY=nvk_... npm run demo
```

The landing page preview uses a recorded run stored in [`lib/recorded-run.json`](lib/recorded-run.json) with its exact date and environment noted alongside the numbers (it was recorded on a one-worker software-emulated cluster, so timings are longer than bare-metal KVM hardware).

---

## CLI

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

---

## Security model

- **Tenant & project isolation**: Every record belongs to an organization; roles (`viewer`, `developer`, `admin`, `owner`) and optional project-scoped API keys are enforced on every route.
- **Closed network by default**: Machines have no egress unless explicitly permitted by a network policy (allowlists always append trailing IPv4/IPv6 deny rules because Virtax allows unmatched egress).
- **Secret separation**: Virtax keys, project secrets, and model provider keys are encrypted at rest with AES-256-GCM bound to their context. Virtax and model keys never enter guest machines. Project secrets are excluded from template setup so they are not persisted inside snapshots.
- **Safe artifacts**: Guest-generated bytes are always served with `Content-Type: application/octet-stream`, `Content-Disposition: attachment`, and `Content-Security-Policy: sandbox; default-src 'none'`.
- **Snapshot caution**: Virtax points include guest memory. Clear any sensitive in-memory values before capturing a checkpoint.

---

## Testing & verification

```bash
npm run typecheck      # TypeScript check
npm run lint           # ESLint
npm run build          # Next.js production build
npx knip               # Unused files, exports, and dependencies
npm test               # Unit, adapter, access/RBAC, and engine tests (requires PostgreSQL)
npm run test:e2e       # Playwright browser tests
```

For real Virtax cluster verification (creates a base machine, captures a point, forks two concurrent machines, asserts filesystem/process isolation, verifies the point outlives the parent machine, and cleans up all resources):

```bash
VIRTAX_API=... VIRTAX_API_KEY=... npm run test:virtax
```

---

## UI & design system

The frontend adapts the monochrome, high-contrast design system and amber dawn/halftone/ASCII CSS art treatments from the sibling `canary-market` application: `Geist`, `Geist Mono`, and `Outfit` variable fonts, rounded pill navigation, responsive mobile bottom nav, command palette (`Ctrl/Cmd+K`), dark/light theme support, and accessible icon+label status badges.

---

## License

Apache-2.0
