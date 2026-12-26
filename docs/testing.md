# Testing

## Unit, adapter, access, and engine tests

These are the main suite. The unit and adapter tests run without a database;
the access and engine tests need PostgreSQL, because the harness
(`tests/support/world.ts`) creates a fresh throwaway database per test file.

```bash
docker compose up -d   # start Postgres (user nivra, database nivra_test, port 5432)
npm test               # runs tests/*.test.ts
docker compose down    # stop Postgres (add -v to wipe its data)
```

No Docker? Point the suite at any PostgreSQL 16+ you already run, as long as
a user can create databases on it:

```bash
TEST_DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5432/nivra_test npm test
```

The default when `TEST_DATABASE_URL` is unset is
`postgres://nivra:nivra@127.0.0.1:5432/nivra_test`, which is exactly what
`docker-compose.yml` provides.

Expected outcome (verified 2026-12-26): all four files pass — 8 access,
3 adapter, 13 engine, 8 unit tests, 32 in total.

## Troubleshooting

- `ECONNREFUSED` on `127.0.0.1:5432`: Postgres is not running — start it with
  `docker compose up -d`, or set `TEST_DATABASE_URL` to a running instance.
- `ENOSPC: no space left on device` during a run: the harness writes test
  artifacts under your temp directory, and a small `/tmp` (for example a
  512 MB tmpfs) can fill up. Point `TMPDIR` at a directory with room, e.g.
  `TMPDIR=$HOME/.test-tmp npm test`.

## Real Virtax cluster tests

`tests/real/cluster.test.ts` runs against a live Virtax cluster: it creates a
base machine, captures a point, forks two concurrent machines, asserts
filesystem/process isolation, verifies the point outlives the parent machine,
and cleans up all resources. It is not part of `npm test`.

```bash
VIRTAX_API=... VIRTAX_API_KEY=... npm run test:virtax
```

## Browser (E2E) tests

Playwright tests in `tests/e2e/` exercise the running web app in a browser.

```bash
npm run test:e2e
```

## Typecheck and lint

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
```
