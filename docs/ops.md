# NIVRA live demo — operations runbook

How the public demo at <https://nivra-virtax.boxd.sh> is hosted, how to
wake it, how to restart it, and what to do when it is down.

> This runbook describes the **live demo deployment only**. For running
> NIVRA yourself, see the Quick start in the README and
> [`docs/deploy.md`](deploy.md). The live demo is **not** deployed the
> Supabase + Cloudflare + Railway way; it runs on a single Boxd machine.

## Architecture — what runs where

```text
Visitor
  └─ https://nivra-virtax.boxd.sh
       └─ Boxd machine "nivra-virtax" (Frankfurt, Ubuntu 24.04,
          16 vCPU / 32 GiB, host kernel 6.18.0-boxd6)
            ├─ QEMU nested VM "nivra-nested" (Ubuntu 24.04,
            │  kernel 6.17.0-42-generic, 8 vCPU / 15 GiB, /dev/kvm)
            │   └─ Virtax 0.1.21, single node: control ctl-0,
            │      worker worker-0, ingress ingress-0.
            │      API on 127.0.0.1:7400 (QEMU hostfwd), console :7480.
            ├─ PostgreSQL 16 (local, database/user `nivra`)
            ├─ NIVRA web app — `npm start`, port 3000
            └─ NIVRA worker — `npm run worker` (concurrency 8)
```

Why the nested VM: the Boxd host kernel (`6.18.0-boxd6`) cannot build the
Virtax host module (its kernel configuration is not shipped; see
[boxd-sh/virtax #2049](https://github.com/boxd-sh/virtax/issues/2049)).
So Virtax runs one layer deeper, inside a nested VM whose kernel
(`6.17.0-42-generic`) can build it. It is a real Virtax cluster — real
microVMs, real points — just nested. Nothing about this is hidden from
users; the README says the same.

### The supervisors — the part that actually keeps it up

Nothing on the Boxd machine survives on its own:

- `boxd machines exec` runs each command in a fresh PID namespace as
  root; background processes **do not persist** across exec calls, and
  there is no systemd as PID 1 in the exec namespace.
- Direct SSH from the operator VM is blocked by its egress proxy.

So each of the four stack pieces is held up by a **supervisor process
running on the operator VM** (Muse's VM), holding one long-lived
`stream_exec` connection open to the Boxd machine:

| Supervisor (on operator VM) | Holds up on the Boxd machine |
| --- | --- |
| `run-nested-qemu.py` | QEMU nested VM (`qemu-system-x86_64 … /root/nested/nested.qcow2`) |
| `run-postgres.py` | PostgreSQL 16 |
| `run-nivra-web.py` | `npm start` (port 3000) in `/root/NIVRA` |
| `run-nivra-worker.py` | `npm run worker` in `/root/NIVRA` |

Each supervisor restarts its own process if the stream ends or errors
(it re-creates its Boxd client on every attempt and retries after 5 s).
But the supervisors themselves are ordinary processes on the operator
VM: **if that VM restarts, or the supervisors are killed, the whole
stack goes down with them.** That is what the keep-alive (below) is for.

Files on the operator VM (not in this repo):

- `~/workspace/nivra-virtax/run-*.py` — the four supervisors
- `~/workspace/nivra-virtax/start-supervisors.sh` — starts missing ones
- `~/workspace/nivra-virtax/keep-alive.py` — the keep-alive script
- `~/workspace/nivra-virtax/logs/` — `run-*.log`, `keep-alive.log`,
  `run-*.pid`
- `~/workspace/nivra-virtax/.venv-boxd/` — Python venv with the Boxd SDK

All supervisor/keep-alive commands use that venv's Python and this env
var (gRPC through the egress proxy otherwise fails certificate
verification):

```bash
export GRPC_DEFAULT_SSL_ROOTS_FILE_PATH=/run/hatch/egress-tls/ca-bundle.pem
```

## Keep-alive (automatic)

`keep-alive.py` runs every **30 minutes** as a scheduled job
(`nivra-keep-alive`). The Boxd machine hibernates after **4 hours idle**
(`hibernate_after=14400`), so a 30-minute cadence also keeps it awake.

Each run: checks the site → if down, wakes the machine via the Boxd API
if asleep → (re)starts any missing supervisors, staggered in dependency
order → polls the site for up to 10 minutes. Exit 0 means the site
returns HTTP 200 at the end. It logs to `logs/keep-alive.log` and never
logs secrets.

Run it by hand any time:

```bash
GRPC_DEFAULT_SSL_ROOTS_FILE_PATH=/run/hatch/egress-tls/ca-bundle.pem \
  ~/workspace/nivra-virtax/.venv-boxd/bin/python \
  ~/workspace/nivra-virtax/keep-alive.py
```

## How to wake the machine

The machine hibernates after 4 h idle. A plain HTTPS visit to the site
does **not** reliably wake it (bot protection is `sleep_only`).

```bash
# Check state first (status, hibernated_at):
GRPC_DEFAULT_SSL_ROOTS_FILE_PATH=/run/hatch/egress-tls/ca-bundle.pem \
  ~/workspace/nivra-virtax/.venv-boxd/bin/python \
  ~/workspace/custom-connectors/custom.boxd/bin/boxd_cli.py \
  machines get nivra-virtax
```

Wake it with the Boxd API (`machines.wake("nivra-virtax")` in Python, or
any `machines.exec` call, which wakes a sleeping machine first), then
wait until `status` is `running` and `hibernated_at` is empty. Waking
alone does **not** restart the stack — the supervisors must be
(re)started afterwards, because their streams died with the sleep. The
keep-alive script does both steps; run it instead of doing this by hand.

## How to restart each part of the stack

Restart missing supervisors (detached, in dependency order, with a
stagger so each layer is up before the next starts):

```bash
cd ~/workspace/nivra-virtax
./start-supervisors.sh            # everything missing, in order
./start-supervisors.sh nivra-web  # just one: nested-qemu | postgres | nivra-web | nivra-worker
```

Or start one supervisor directly (same effect, stays in foreground):

```bash
GRPC_DEFAULT_SSL_ROOTS_FILE_PATH=/run/hatch/egress-tls/ca-bundle.pem \
  ~/workspace/nivra-virtax/.venv-boxd/bin/python run-nivra-web.py
```

Start order matters: **QEMU → Postgres → web + worker**. The web app
and worker need Postgres and the Virtax API (port 7400, inside the
nested VM); if they start too early they fail and their supervisors
retry them every 5 s until the dependencies are up, so a wrong order
still recovers, just slower.

After a restart, the nested VM boots, Virtax comes up, Postgres does
automatic crash recovery if it was interrupted (this is normal — look
for `database system is ready to accept connections`), then Next.js
reports `Ready` and the worker logs `worker started`.

## How to check health

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://nivra-virtax.boxd.sh/
# 200 = up. 502/503 or timeout = down (or still waking — wait a minute and retry).

pgrep -af 'run-(nested-qemu|postgres|nivra-web|nivra-worker)[.]py'
# Expect 4 supervisor processes on the operator VM. Fewer = run start-supervisors.sh.

tail -n 20 ~/workspace/nivra-virtax/logs/run-nivra-web.log
# Expect Next.js "Ready in …ms". Repeated "stream error:" lines mean the
# Boxd connection is broken, not the app — check the machine state.

tail -n 20 ~/workspace/nivra-virtax/logs/run-nivra-worker.log
# Expect {"msg":"worker started","concurrency":8}.

tail -n 20 ~/workspace/nivra-virtax/logs/run-postgres.log
# Expect "database system is ready to accept connections".

tail -n 20 ~/workspace/nivra-virtax/logs/run-nested-qemu.log
# Expect "Starting QEMU nested VM..." then silence while it runs.
# Repeated restarts here mean QEMU itself is crashing — see below.
```

Note: `GET /health` returned **404** on the live site when last checked
(2026-12-26); do not use it as a health signal. The site root returning
200 is the check.

## When the site is down

1. **Check the site twice, a minute apart.** The first visit after a
   sleep is slow; a single timeout proves nothing.
2. **Check the machine:** `machines get nivra-virtax`. If
   `status` is not `running` or `hibernated_at` is set, wake it (above)
   and go to step 3. If it is `running`, the machine is fine — the
   stack on it (or the supervisors) is the problem.
3. **Run the keep-alive script by hand** (command above). It wakes the
   machine if needed, restarts missing supervisors, and polls the site
   for up to 10 minutes. If it exits 0, you are done.
4. **If it still fails, read the logs in order:** `keep-alive.log`
   (which step failed), then `run-nested-qemu.log`,
   `run-postgres.log`, `run-nivra-web.log`, `run-nivra-worker.log`.
   - `stream error: … RST_STREAM / Socket closed` on all four at once
     usually means the operator VM restarted or the Boxd connection
     dropped; restarting the supervisors (step 3) is the fix.
   - `stream error: … CERTIFICATE_VERIFY_FAILED` / proxy errors mean
     the egress CA env var is missing — re-export it and restart the
     supervisors.
   - `ModuleNotFoundError: No module named 'boxd'` means the wrong
     Python was used — always use `.venv-boxd/bin/python`.
   - QEMU restarting in a tight loop: check the nested disk still
     exists (`/root/nested/nested.qcow2`) via an exec call; do not
     delete or recreate it without asking — it holds the Virtax state.
   - Postgres `database system was not properly shut down` followed by
     `ready to accept connections` is normal crash recovery, not data
     loss.
5. **Do not delete the Boxd machine, do not recreate it, and do not
   spend money** without explicit approval. The machine runs on granted
   Boxd credits; deleting it destroys the nested VM, the database, and
   the demo data.

## Known limitations (honest)

- **The stack does not survive on its own.** A hibernation, or a
  restart of the operator VM, takes the site down until the keep-alive
  (within 30 minutes) or a manual run puts the supervisors back. A
  full hibernation → wake → stack-recovery cycle has **not** been
  verified end-to-end as of 2026-12-26; the keep-alive's wake +
  supervisor-restart path has been tested live (supervisor kill and
  restart, site back to 200), but nobody has deliberately hibernated
  the machine and watched it come back.
- **The demo is deliberately open** (`NIVRA_DEMO_OPEN=1`): every
  visitor plays as the Demo Org's owner and can change or delete the
  demo data. The Orderbook demo can be rebuilt with `npm run demo`.
- **First visit after a sleep is slow** even when everything works:
  wake + nested VM boot + Postgres recovery + Next.js start takes a
  few minutes. If the link does not answer immediately, try again in
  a minute or two.
