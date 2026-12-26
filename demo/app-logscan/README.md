# Logscan — the second demo workload

A slow web-server log analyser: 20,000 lines of access log, three jobs, and
the same fork → branches → checkpoint flow as Orderbook, on a different
project so the demo proves NIVRA generalises beyond one sample app.

## The app

- `seed.py` — makes `access.log` (20,000 lines, seeded, identical every run).
- `logscan/parse.py` — splits one log line into `(ip, method, path, code, size)`.
- `logscan/count.py` — `count_by_code`: lines per HTTP status code. Slow on
  purpose: it reads the whole file once per status code.
- `logscan/top.py` — `top_paths`: the most requested paths. Slow on purpose:
  it reads the whole file once per distinct path.
- `logscan/report.py` — `write_report`: one `ip code path` line per log line.
  Slow on purpose: it reads every line into memory and joins them into one
  big string before writing anything.
- `bench.py` — measures the three jobs (best of three runs) and prints JSON.
- `tests/test_logscan.py` — 6 tests: counts add up and match a plain
  `Counter`, top paths match a plain `Counter` (including tie-breaking),
  the report has every line in order, and an empty log reports zero lines.

## The branches

`demo/run-logscan.ts` submits one task with four branches, each running a
rule-based demo engineer playbook (the same playbooks as Orderbook — the
engineer detects which project it is in and applies that project's fix):

| Branch | Playbook | Fix |
| --- | --- | --- |
| Better algorithm | `algorithm` | Count paths with one `Counter` pass instead of a scan per path |
| Less memory | `memory` | Stream the report out line by line instead of building one big string |
| Fewer reads | `database` | Count codes in a single pass instead of re-reading the file per code |
| Profile first | `profile` | Profiles the three jobs, then applies the fix for the most expensive one |

Run it with `npm run demo:logscan` (needs `NIVRA_API_KEY` and `NIVRA_URL`
when NIVRA is not on localhost:3000).
