# Second demo workload: Logscan

Orderbook proves NIVRA can fork one task into four machines. Logscan proves it
generalises: a different project, a different template, a different slow app —
the same fork → branches → checkpoint flow, the same four rule-based demo
engineer playbooks, no new agent code on the API side.

## The workload

Logscan (`demo/app-logscan/`) is a slow web-server log analyser: 20,000 lines
of access log, three jobs, six tests.

- `seed.py` — makes `access.log` (20,000 lines, seeded, identical every run).
- `logscan/parse.py` — splits one log line into `(ip, method, path, code, size)`.
- `logscan/count.py` — `count_by_code`: lines per HTTP status code. Slow on
  purpose: it reads the whole file once per status code.
- `logscan/top.py` — `top_paths`: the most requested paths. Slow on purpose:
  it reads the whole file once per distinct path.
- `logscan/report.py` — `write_report`: one `ip code path` line per log line.
  Slow on purpose: it reads every line into memory and joins them into one
  big string before writing anything.
- `bench.py` — measures the three jobs (best of three runs), prints JSON, and
  describes its jobs and their fixes (`jobs()`, `PROFILE_MAP`) for the
  profiler playbook.
- `tests/test_logscan.py` — 6 tests: counts add up and match a plain
  `Counter`, top paths match a plain `Counter` (including tie-breaking), the
  report has every line in order, and an empty log reports zero lines.

`demo/run-logscan.ts` submits the task *"The nightly log job is slow. Make it
cheaper to run without changing what it returns."* with four branches
(`npm run demo:logscan`):

| Branch | Playbook | Fix |
| --- | --- | --- |
| Better algorithm | `algorithm` | Count paths with one `Counter` pass instead of a scan per path |
| Less memory | `memory` | Stream the report out line by line instead of building one big string |
| Fewer reads | `database` | Count codes in a single pass instead of re-reading the file per code |
| Profile first | `profile` | Profiles the three jobs, then applies the fix for the most expensive one |

## What changed in the engineer

`src/agents/demo/engineer.py` now detects which sample app it is in
(`logscan/top.py` present → Logscan, else Orderbook) and applies that app's
rules, focus metric, and profiler mapping. The four playbook names are
unchanged, so the API schema (`src/api/schemas.ts`) needed no change, and the
Orderbook demo is unaffected — all four Orderbook playbooks were re-run
locally after the change and still pass with the same results. The metrics
list is now built from the keys the app's own `bench.py` reports, and
`profile()` uses the app's `jobs()`/`PROFILE_MAP` when the bench module
provides them (Orderbook's bench has neither, so it keeps its fixed jobs).

The updated engineer was copied to the live build (`/root/NIVRA` on the Boxd
machine) and its checksum verified before the live run below.

## Live run (26 December 2026)

Run against the live Virtax cluster (Virtax 0.1.21, nested VM on Boxd) at
https://nivra-virtax.boxd.sh — execution
[`exe_1masm9wgdcczgfsafhd3cqsmc`](https://nivra-virtax.boxd.sh/app/executions/exe_1masm9wgdcczgfsafhd3cqsmc),
project Logscan (`prj_1masm9dyjepmjp6bj0s3vap4n`), template `logscan v1`
(`tpl_1masm9esca3n94gwp531z4769`, checkpoint `cpt_1masm9sygtbxdcm0edqj7167y`).
Template build: machine boot 6.0 s, setup 4.4 s, point capture 0.6 s.
Submitted 16:52:49 UTC, all four branches complete 16:53:11 UTC (21.6 s).

| Branch | Measured result | Improvement |
| --- | --- | --- |
| **A — Better algorithm** | Top paths **985.4 → 25.2 ms** (fork 1.8 s, run 11.9 s) | 39× |
| **B — Less memory** | Report peak memory **5351.2 → 21.7 KB** (fork 1.9 s, run 16.1 s) | 247× |
| **C — Fewer reads** | Count by code **135.5 → 25.4 ms** (fork 1.8 s, run 14.7 s) | 5.3× |
| **D — Profile first** | Top paths **989.2 → 24.7 ms** (fork 1.8 s, run 18.9 s) | 40× |

All four branches passed **6 of 6 tests**. The branch A checkpoint was then
restored as a fresh environment (`env_1masmajvaage9qfccm07mmzyq`) and its
tests re-run: **"Ran 6 tests in 0.854s — OK"**.

Local check before the live run (this VM, slower shared CPUs): all four
Logscan playbooks and all four Orderbook playbooks pass — Logscan top paths
5002.1 → 111.3 ms, report peak memory 5351.2 → 21.7 KB, count by code
2200.9 → 294.3 ms, profiled top paths 12075.3 → 499.3 ms (profiled numbers
carry profiler overhead); Orderbook recommendation 130.7 → 0.8 ms, export
peak 580 → 1.4 KB, report queries 2127 → 1, profiled report 493 → 1.6 ms.
