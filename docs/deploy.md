# Deployment Checklist (Free Tier)

This guide walks through deploying NIVRA using web dashboards and free tiers — no Cloudflare R2 or credit card for storage needed:

- **Supabase** → PostgreSQL database (`DATABASE_URL`) **and** artifact storage (Supabase Storage S3 API)
- **Cloudflare Workers** → Web app and REST API (`/api/v1`)
- **Railway** → Background worker (`npm run worker`)
- **Virtax cluster** → Linux server with KVM and kernel `>= 6.17` (connected inside the app under **Settings → Virtax**)

> Generate **one** encryption secret and save it before starting — you will paste the exact same value into both Cloudflare and Railway:
>
> ```bash
> openssl rand -base64 32
> ```

---

## 1. Supabase (Database + Artifact Storage)

### Database (PostgreSQL)
- [ ] Go to [supabase.com](https://supabase.com) and click **New Project**.
- [ ] Pick a project name, region (close to your Cloudflare/Railway region), and a strong **database password**. Save the password and note your **project region** (e.g. `eu-west-1` or `us-east-1`).
- [ ] Once ready, click **Connect** at the top of the dashboard.
- [ ] Copy the **Session pooler** connection string (port **`5432`**).
  - Do **not** use Transaction pooler (port `6543`) — NIVRA's reconciler uses `pg_try_advisory_lock` and `postgres.js` prepared statements, which require session-level connections.
  - Format: `postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require`
- [ ] Run the database migrations once (from your machine or a Railway shell):
  ```bash
  DATABASE_URL="postgresql://..." npm run migrate
  ```

### Artifact Storage (S3-Compatible, Included Free)
Workers do not have a local disk, so artifacts (patches, logs, reports, files) go in Supabase Storage via its built-in S3 API:

- [ ] In your Supabase project, open **Storage** → **New bucket**.
- [ ] Name it `nivra-artifacts`, leave it **private** (Public bucket **off**), and click **Save**.
- [ ] Open **Storage → Settings** (or **Project Settings → Storage**).
- [ ] Under **S3 Connection**, copy:
  - **S3 Endpoint**: `https://<PROJECT_REF>.supabase.co/storage/v1/s3`
  - **Region**: your project's region (e.g. `eu-west-1`, **not** `auto`)
- [ ] Under **S3 Access Keys**, click **New access key**, give it a name (e.g. `nivra`), and save:
  - **Access Key ID**
  - **Secret Access Key**

---

## 2. Cloudflare Workers (Web App & REST API)

- [ ] In the Cloudflare Dashboard, go to **Compute (Workers)** → **Workers & Pages** → **Create** → **Import a repository**.
- [ ] Select **`Timioni001/NIVRA`** on branch **`main`**.
- [ ] Set the build settings:
  - **Build command**: `npm run cf:build`
  - **Deploy command**: `npm run cf:deploy`
- [ ] Deploy once to get your `*.workers.dev` URL (or attach your custom domain under **Settings → Domains & Routes**).
- [ ] Open your Worker → **Settings → Variables and Secrets** and add:

| Name | Type | Value |
| --- | --- | --- |
| `DATABASE_URL` | Secret | Your Supabase **Session pooler** URL (port `5432`) |
| `NIVRA_SECRET` | Secret | Your generated 32-byte base64 secret |
| `NIVRA_URL` | Variable | Your deployed URL (e.g. `https://nivra.<subdomain>.workers.dev`) |
| `NIVRA_DB_POOL` | Variable | `4` (keeps serverless connections under Supabase limits) |
| `NIVRA_ARTIFACT_STORE` | Variable | `s3` |
| `S3_REGION` | Variable | Your Supabase project region (e.g. `eu-west-1`) |
| `S3_BUCKET` | Variable | `nivra-artifacts` |
| `S3_ENDPOINT` | Secret | `https://<PROJECT_REF>.supabase.co/storage/v1/s3` |
| `S3_ACCESS_KEY_ID` | Secret | From Supabase **S3 Access Keys** |
| `S3_SECRET_ACCESS_KEY` | Secret | From Supabase **S3 Access Keys** |
| `NIVRA_SIGNUPS` | Variable | `open` (change to `closed` after your team joins) |

- [ ] *(Optional)* If you want one shared Virtax cluster for every org, also add `VIRTAX_API` and `VIRTAX_API_KEY` as secrets. Otherwise connect per-org inside the app.
- [ ] Trigger a redeploy so the new variables take effect.

> **Note:** OpenNext currently marks Node.js middleware (`proxy.ts`) as experimental on Cloudflare Workers. If you hit any middleware issue after deploying, check the Worker logs under **Observability**.

---

## 3. Railway (Background Worker)

The durable job worker (`npm run worker`) must run as an always-on Node.js process because it polls PostgreSQL continuously, holds `pg_try_advisory_lock` for reconciliation, and maintains a persistent connection to Virtax.

- [ ] Go to [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub repo**.
- [ ] Select **`Timioni001/NIVRA`**.
- [ ] Open the service → **Settings**:
  - **Build Command**: `npm ci`
  - **Start Command**: `npm run worker`
- [ ] Open the service → **Variables** and add the **exact same** values as Cloudflare:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Same Supabase **Session pooler** URL (port `5432`) |
| `NIVRA_SECRET` | **Exact same** 32-byte base64 secret as Cloudflare |
| `NIVRA_URL` | Your Cloudflare Worker URL |
| `NIVRA_DB_POOL` | `6` |
| `NIVRA_ARTIFACT_STORE` | `s3` |
| `S3_REGION` | Same Supabase project region (e.g. `eu-west-1`) |
| `S3_BUCKET` | `nivra-artifacts` |
| `S3_ENDPOINT` | Same Supabase S3 endpoint |
| `S3_ACCESS_KEY_ID` | Same Supabase S3 Access Key ID |
| `S3_SECRET_ACCESS_KEY` | Same Supabase S3 Secret Access Key |
| `NIVRA_WORKER_CONCURRENCY` | `8` |

- [ ] *(Optional)* Run migrations once right from Railway if you don't want to run them locally — temporarily set the start command to `npm run migrate`, wait for it to succeed, then switch it back to `npm run worker`.
- [ ] Deploy and confirm the Railway logs show `worker started`.

---

## 4. Connect Virtax & Smoke Test

- [ ] Open your deployed Cloudflare Worker URL (`https://...`).
- [ ] Sign up and create your organization.
- [ ] Confirm the overview no longer shows the "No NIVRA worker is running" warning (your Railway worker sends heartbeats to PostgreSQL).
- [ ] Go to **Settings → Virtax** and enter your Virtax cluster API URL and API key.
  - Virtax itself requires a Linux x86-64 or arm64 server with KVM and kernel `>= 6.17`.
- [ ] *(Optional)* Set `NIVRA_SIGNUPS=closed` in Cloudflare once your team has joined.
