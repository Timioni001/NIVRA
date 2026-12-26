# Real coding agent run — status: BLOCKED (no model key)

Date: 2026-12-26. Workstream C: prove a real coding agent can drive NIVRA end to end.

## Verdict

**BLOCKED — no model API key exists anywhere.** No real-agent execution was
run, and none was faked: the rule-based demo engineer (`src/agents/demo/`)
was deliberately not used as a stand-in.

## What was verified (key search, values never printed or stored)

1. **Live deployment env** — `/root/NIVRA/.env` on Boxd machine
   `nivra-virtax`: variable names present are `DATABASE_URL`,
   `NIVRA_SECRET`, `NIVRA_URL`, `NIVRA_ARTIFACT_STORE`, `VIRTAX_API`,
   `VIRTAX_API_KEY`, `NIVRA_SIGNUPS`, `NIVRA_DB_POOL`, `NIVRA_DEMO_OPEN`.
   `ANTHROPIC_API_KEY`: absent. `OPENAI_API_KEY`: absent. The only
   `*_API_KEY` present is `VIRTAX_API_KEY` (the Virtax operator key, not a
   model key).
2. **Repo clone** — `~/workspace/nivra-virtax/NIVRA/`: no `.env` file exists;
   `.env.example` defines no model-key variable. A search of the source for
   key patterns found nothing.
3. **Database (the actual store)** — NIVRA does not read model keys from
   environment variables. A key is entered in the app under
   **Settings → Models**, sealed with `NIVRA_SECRET`, and stored in the
   `model_providers` table (`src/control/settings.ts`,
   `src/agents/model.ts`). Querying that table on the live database:
   **`select count(*) from model_providers` → 0 rows.** No provider is
   configured for any organization.

## What is needed to unblock

One model provider, added in the live app at
https://nivra-virtax.boxd.sh/app/settings/models (guest/demo mode is on, so
it opens as the Demo Org owner) — **Settings → Models → Add model**:

- **Option A (preferred): Anthropic.** Kind: "Anthropic Messages API".
  Address (prefilled): `https://api.anthropic.com`. Model (prefilled):
  `claude-opus-5-6` (any Claude model works). Key: an Anthropic API key
  from https://console.anthropic.com/settings/keys (starts `sk-ant-`).
  Needs a paid Anthropic account / credits; the key is sealed in NIVRA's
  database and never enters the branch machine.
- **Option B: OpenAI-compatible.** Kind: "OpenAI-compatible chat API".
  Address: e.g. `https://api.openai.com/v1`. Model: e.g. `gpt-5` or any
  chat-completions model. Key: an OpenAI API key from
  https://platform.openai.com/api-keys (starts `sk-proj-`), or a key for
  any OpenAI-compatible endpoint.

Either key is entered once in the Settings UI — never pasted in chat, never
committed to the repo. NIVRA's worker then drives the model through
`src/agents/model.ts` (host-side loop; the model only ever runs shell
commands inside the branch machine).

## Planned run once a key exists

1. Fork a branch of the Orderbook template (or the second template, if one
   exists by then) in the live app.
2. Give the branch a small real code task with a check command, using agent
   kind `model` with the configured provider and a step limit.
3. Record here: execution ID, branch, model, result (tests/logs), and the
   execution page URL.

## Stack state during this check

The live site was down on arrival (HTTP 502 — the Boxd machine was running
but the four supervisor processes on this VM had stopped). All four were
restarted (`run-postgres.py`, `run-nested-qemu.py`, `run-nivra-web.py`,
`run-nivra-worker.py`); the site returned HTTP 200 afterwards and the DB
query above ran against the live database.
