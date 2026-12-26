import type { Actor } from "../control/access.ts";
import { actorFromKey, actorFromSession, demoActor } from "../control/auth.ts";
import { sha256 } from "../core/crypto.ts";
import { AppError } from "../core/errors.ts";
import { db, json } from "../db/index.ts";

const COOKIE = "nivra_session";
const MAX_BODY = 12 * 1024 * 1024;

export function sessionToken(req: Request): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && value) return value;
  }
  return undefined;
}

const secure = () => (process.env.NIVRA_URL ?? "").startsWith("https://");
export const sessionCookie = (token: string, expires: Date) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure() ? "; Secure" : ""}`;
export const clearedCookie = () => sessionCookie("", new Date(0));

/** A browser sends its cookie by itself, so a change made with a cookie must come from NIVRA's own pages. */
export function checkOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) throw new AppError("forbidden", "This request has no Origin header. Use an API key outside the browser.");
  const allowed = [process.env.NIVRA_URL && new URL(process.env.NIVRA_URL).host, req.headers.get("host")];
  if (!URL.canParse(origin) || !allowed.includes(new URL(origin).host)) throw new AppError("forbidden", "This request came from another site.");
}

export async function authenticate(req: Request): Promise<Actor> {
  const header = req.headers.get("authorization");
  if (header) {
    const token = /^Bearer (nvk_[A-Za-z0-9_-]+)$/.exec(header)?.[1];
    const actor = token && (await actorFromKey(token));
    if (!actor) throw new AppError("unauthenticated", "This API key is wrong, expired or revoked. Make a new one under Settings, API keys.");
    return actor;
  }
  const token = sessionToken(req);
  const actor = token && (await actorFromSession(token));
  if (actor) {
    if (req.method !== "GET" && req.method !== "HEAD") checkOrigin(req);
    return actor;
  }
  // Hackathon demo mode (NIVRA_DEMO_OPEN=1): no session, no sign-in — the
  // request runs as the Demo Org's owner, so anyone can play around with
  // the real product: create, fork, run, edit and delete.
  const demo = await demoActor();
  if (demo) {
    if (req.method !== "GET" && req.method !== "HEAD") checkOrigin(req);
    return demo;
  }
  throw new AppError("unauthenticated", "Sign in, or send an API key as a bearer token.");
}

export async function readBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) throw new AppError("invalid_request", "The request is over 12 MB.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_BODY) throw new AppError("invalid_request", "The request is over 12 MB.");
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new AppError("invalid_request", "The request body isn't valid JSON."); }
}

/** A fixed one-minute window per bucket, counted in the database so every web process shares it. */
export async function limit(bucket: string, perMinute: number): Promise<void> {
  const [r] = await db()<{ hits: number; left: number }[]>`insert into rate_limits (bucket, window_start, hits) values (${bucket}, date_trunc('minute', now()), 1)
    on conflict (bucket, window_start) do update set hits = rate_limits.hits + 1 returning hits, ceil(60 - extract(second from now()))::int as left`;
  if (r!.hits > perMinute) throw new AppError("rate_limited", `Too many requests. Try again in ${r!.left} s.`, { retry_after: r!.left });
}

/** Runs a change once per Idempotency-Key and answers a repeat with the first answer. A failure frees the key. */
export async function once(actor: Actor, key: string, request: string, run: () => Promise<{ status: number; body: unknown }>): Promise<{ status: number; body: unknown; repeated: boolean }> {
  if (key.length > 200) throw new AppError("invalid_request", "Keep the Idempotency-Key under 200 characters.");
  const hash = sha256(`${actor.id}\n${request}`);
  const [mine] = await db()`insert into idempotency_keys (org_id, key, request_hash) values (${actor.orgId}, ${key}, ${hash}) on conflict do nothing returning key`;
  if (!mine) {
    const [had] = await db()<{ request_hash: string; status: number | null; response: unknown }[]>`select request_hash, status, response from idempotency_keys where org_id = ${actor.orgId} and key = ${key}`;
    if (had && had.request_hash !== hash) throw new AppError("idempotency_mismatch", "This Idempotency-Key was used for a different request.");
    if (had?.status) return { status: had.status, body: had.response, repeated: true };
    throw new AppError("conflict", "The first request with this Idempotency-Key is still running. Try again in a moment.");
  }
  try {
    const r = await run();
    await db()`update idempotency_keys set status = ${r.status}, response = ${json(r.body ?? null)} where org_id = ${actor.orgId} and key = ${key}`;
    return { ...r, repeated: false };
  } catch (error) {
    await db()`delete from idempotency_keys where org_id = ${actor.orgId} and key = ${key} and status is null`;
    throw error;
  }
}
