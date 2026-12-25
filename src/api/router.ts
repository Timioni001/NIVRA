import { z } from "zod";
import * as access from "../control/access.ts";
import * as auth from "../control/auth.ts";
import * as cluster from "../control/cluster.ts";
import * as projects from "../control/projects.ts";
import * as reads from "../control/reads.ts";
import * as settings from "../control/settings.ts";
import * as work from "../control/workloads.ts";
import { AppError } from "../core/errors.ts";
import { log } from "../core/log.ts";
import { InfraError } from "../virtax/errors.ts";
import { authenticate, checkOrigin, clearedCookie, limit, once, readBody, sessionCookie, sessionToken } from "./http.ts";
import * as s from "./schemas.ts";

type Actor = access.Actor;
interface Call<B, Q> { actor: Actor; body: B; query: Q; params: Record<string, string>; req: Request }
interface Reply { status?: number; body?: unknown; headers?: Record<string, string>; raw?: Uint8Array }
interface Route { method: string; pattern: RegExp; names: string[]; open: boolean; body?: z.ZodType; query?: z.ZodType; storable: boolean; run: (c: Call<never, never>) => Promise<Reply> }

const routes: Route[] = [];
const none = z.object({});

function on<B extends z.ZodType = typeof none, Q extends z.ZodType = typeof none>(spec: string, o: { body?: B; query?: Q; open?: boolean; /** The answer holds a secret, so it is never stored for repeats. */ secret?: boolean }, run: (c: Call<z.infer<B>, z.infer<Q>>) => Promise<Reply | unknown>, status = 200): void {
  const [method, path] = spec.split(" ") as [string, string];
  const names: string[] = [];
  const pattern = new RegExp(`^${path.replace(/:([a-z]+)/g, (_, n: string) => (names.push(n), "([A-Za-z0-9_]+)"))}$`);
  routes.push({ method, pattern, names, open: o.open ?? false, body: o.body, query: o.query, storable: method === "POST" && !o.secret, run: async (c) => {
    const r = await run(c as unknown as Call<z.infer<B>, z.infer<Q>>);
    return isReply(r) ? r : { status, body: r };
  } });
}
const REPLY = Symbol("reply");
const reply = (r: Reply): Reply => Object.assign(r, { [REPLY]: true });
const isReply = (r: unknown): r is Reply => typeof r === "object" && r !== null && REPLY in r;
const done = reply({ status: 204 });

// ---- accounts

on("GET /health", { open: true }, async () => ({ ok: true }));
const session = (i: auth.SessionInfo, status: number) => reply({ status, body: { user: i.user, org_id: i.org_id }, headers: { "set-cookie": sessionCookie(i.token, i.expires) } });
on("POST /auth/sign-up", { open: true, body: s.signUp, secret: true }, async ({ body, req }) => {
  checkOrigin(req);
  await limit("sign-up", 60);
  return session(await auth.signUp(body), 201);
});
on("POST /auth/sign-in", { open: true, body: s.signIn, secret: true }, async ({ body, req }) => {
  checkOrigin(req);
  await limit(`sign-in:${body.email}`, 10);
  return session(await auth.signIn(body), 200);
});
on("POST /auth/sign-out", { open: true, secret: true }, async ({ req }) => {
  const token = sessionToken(req);
  if (token) { checkOrigin(req); await auth.signOut(token); }
  return reply({ status: 204, headers: { "set-cookie": clearedCookie() } });
});
on("GET /me", {}, ({ actor }) => auth.me(actor));
on("POST /me/organization", { body: s.switchOrg, secret: true }, async ({ actor, body, req }) => {
  const token = sessionToken(req);
  if (actor.type !== "user" || !token) throw new AppError("forbidden", "Only a signed-in person can switch organizations.");
  await auth.switchOrg(actor, token, body.org_id);
  return done;
});

on("GET /api-keys", {}, async ({ actor }) => ({ data: await auth.listKeys(actor), next_cursor: null }));
on("POST /api-keys", { body: s.createKey, secret: true }, ({ actor, body }) => auth.createKey(actor, body), 201);
on("DELETE /api-keys/:id", {}, async ({ actor, params }) => { await auth.revokeKey(actor, params.id!); return done; });
on("GET /members", {}, ({ actor }) => auth.listMembers(actor));
on("PATCH /members/:id", { body: s.setRole }, async ({ actor, params, body }) => { await auth.setRole(actor, params.id!, body.role); return done; });
on("DELETE /members/:id", {}, async ({ actor, params }) => { await auth.removeMember(actor, params.id!); return done; });
on("POST /invitations", { body: s.invite, secret: true }, ({ actor, body }) => auth.invite(actor, body), 201);
on("POST /invitations/accept", { body: z.object({ token: z.string().max(200) }), secret: true }, ({ actor, body }) => auth.acceptInvitation(actor, body.token));
on("DELETE /invitations/:id", {}, async ({ actor, params }) => { await auth.revokeInvitation(actor, params.id!); return done; });

// ---- settings

on("GET /virtax", {}, async ({ actor }) => { access.requireOrgWide(actor); return cluster.connection(actor.orgId); });
on("PUT /virtax", { body: s.setConnection }, ({ actor, body }) => cluster.setConnection(actor, body));
on("DELETE /virtax", {}, async ({ actor }) => { await cluster.removeConnection(actor); return done; });
on("GET /model-providers", {}, async ({ actor }) => ({ data: await settings.listProviders(actor), next_cursor: null }));
on("POST /model-providers", { body: s.createProvider, secret: true }, ({ actor, body }) => settings.createProvider(actor, body), 201);
on("DELETE /model-providers/:id", {}, async ({ actor, params }) => { await settings.removeProvider(actor, params.id!); return done; });
on("PUT /quotas", { body: s.setQuotas }, ({ actor, body }) => settings.setQuotas(actor, body));

// ---- projects

on("GET /projects", {}, ({ actor }) => reads.listProjects(actor));
on("POST /projects", { body: s.createProject }, ({ actor, body }) => projects.createProject(actor, body), 201);
on("GET /projects/:id", {}, ({ actor, params }) => reads.getProject(actor, params.id!));
on("PATCH /projects/:id", { body: s.updateProject }, ({ actor, params, body }) => projects.updateProject(actor, params.id!, body));
on("GET /projects/:id/secrets", {}, async ({ actor, params }) => ({ data: await projects.listSecrets(actor, params.id!), next_cursor: null }));
on("PUT /projects/:id/secrets/:name", { body: s.setSecret }, async ({ actor, params, body }) => {
  const name = s.secretName.parse(params.name);
  if (name.startsWith("NIVRA_")) throw new AppError("invalid_request", "Names that start with NIVRA_ are reserved.");
  await projects.setSecret(actor, params.id!, name, body.value);
  return done;
});
on("DELETE /projects/:id/secrets/:name", {}, async ({ actor, params }) => { await projects.removeSecret(actor, params.id!, params.name!); return done; });
on("POST /network-policies", { body: s.createPolicy }, ({ actor, body }) => projects.createPolicy(actor, body), 201);
on("DELETE /network-policies/:id", {}, async ({ actor, params }) => { await projects.deletePolicy(actor, params.id!); return done; });

// ---- environments, templates, checkpoints, forks

on("GET /environments", { query: s.page.extend({ deleted: z.enum(["true", "false"]).default("false").transform((v) => v === "true") }) }, ({ actor, query }) => reads.listEnvironments(actor, query));
on("POST /environments", { body: s.createEnvironment }, async ({ actor, body }) => reads.getEnvironment(actor, (await work.createEnvironment(actor, body)).id), 202);
on("GET /environments/:id", {}, ({ actor, params }) => reads.getEnvironment(actor, params.id!));
on("DELETE /environments/:id", {}, async ({ actor, params }) => { await work.actOnEnvironment(actor, params.id!, "destroy"); return reads.getEnvironment(actor, params.id!); }, 202);
for (const act of ["start", "stop"] as const) on(`POST /environments/:id/${act}`, {}, async ({ actor, params }) => { await work.actOnEnvironment(actor, params.id!, act); return reads.getEnvironment(actor, params.id!); }, 202);
on("POST /environments/:id/exec", { body: s.execInEnvironment }, ({ actor, params, body }) => work.execInEnvironment(actor, params.id!, body));
on("PUT /environments/:id/network-policy", { body: s.setEnvironmentPolicy }, async ({ actor, params, body }) => { await work.setEnvironmentPolicy(actor, params.id!, body.network_policy_id); return reads.getEnvironment(actor, params.id!); });

on("GET /templates", { query: s.page }, ({ actor, query }) => reads.listTemplates(actor, query));
on("POST /templates", { body: s.createTemplate }, async ({ actor, body }) => reads.getTemplate(actor, (await work.createTemplate(actor, body)).template_id), 202);
on("GET /templates/:id", {}, ({ actor, params }) => reads.getTemplate(actor, params.id!));
on("DELETE /templates/:id", {}, async ({ actor, params }) => { await work.deleteTemplate(actor, params.id!); return done; });

on("GET /checkpoints", { query: s.page }, ({ actor, query }) => reads.listCheckpoints(actor, query));
on("POST /checkpoints", { body: s.createCheckpoint }, async ({ actor, body }) => reads.getCheckpoint(actor, (await work.createCheckpoint(actor, body)).id), 202);
on("GET /checkpoints/:id", {}, ({ actor, params }) => reads.getCheckpoint(actor, params.id!));
on("DELETE /checkpoints/:id", {}, async ({ actor, params }) => { await work.deleteCheckpoint(actor, params.id!); return done; });

on("GET /forks", { query: s.page }, ({ actor, query }) => reads.listForks(actor, query));
on("POST /forks", { body: s.createFork }, async ({ actor, body }) => reads.getFork(actor, (await work.createFork(actor, body)).id), 202);
on("GET /forks/:id", {}, ({ actor, params }) => reads.getFork(actor, params.id!));

// ---- executions

on("GET /executions", { query: s.page }, ({ actor, query }) => reads.listExecutions(actor, query));
on("POST /executions", { body: s.createExecution }, async ({ actor, body }) => reads.getExecution(actor, (await work.createExecution(actor, body)).id), 202);
on("GET /executions/:id", {}, ({ actor, params }) => reads.getExecution(actor, params.id!));
on("POST /executions/:id/cancel", {}, async ({ actor, params }) => { await work.cancel(actor, { executionId: params.id! }); return reads.getExecution(actor, params.id!); }, 202);
on("POST /executions/:id/rerun", {}, async ({ actor, params }) => reads.getExecution(actor, (await work.rerunExecution(actor, params.id!)).id), 202);
on("GET /branches/:id", {}, ({ actor, params }) => reads.getBranch(actor, params.id!));
on("POST /branches/:id/cancel", {}, async ({ actor, params }) => { await work.cancel(actor, { branchId: params.id! }); return reads.getBranch(actor, params.id!); }, 202);
on("GET /branches/:id/logs", { query: s.logQuery }, ({ actor, params, query, req }) => reads.readLogs(actor, params.id!, query, req.signal));

on("GET /artifacts", { query: s.page.extend({ execution_id: z.string().max(40).optional(), branch_id: z.string().max(40).optional() }) }, ({ actor, query }) => reads.listArtifacts(actor, query));
on("GET /artifacts/:id/content", {}, async ({ actor, params }) => {
  const a = await reads.readArtifact(actor, params.id!);
  // A guest wrote these bytes. They are always a download and never a page on this origin.
  return reply({ status: 200, raw: a.data, headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.path.split("/").at(-1)!)}`, "content-security-policy": "sandbox; default-src 'none'" } });
});

// ---- accounting

on("GET /usage", { query: z.object({ days: z.coerce.number().int().min(1).max(90).default(30) }) }, ({ actor, query }) => reads.usage(actor, query.days));
on("GET /overview", {}, ({ actor }) => reads.overview(actor));
on("GET /events", { query: s.page }, ({ actor, query }) => reads.listEvents(actor, query));
on("GET /audit-events", { query: s.page }, ({ actor, query }) => reads.listAudit(actor, query));

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  throw new AppError("invalid_request", issues[0]!.path ? `${issues[0]!.path}: ${issues[0]!.message}` : issues[0]!.message, { issues });
}

const answer = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });

/** One request to `/api/v1`, from any host that speaks the web's Request and Response. */
export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/v1/, "").replace(/\/$/, "") || "/";
  const requestId = crypto.randomUUID();
  const base = { "x-request-id": requestId };
  try {
    const matches = routes.filter((r) => r.pattern.test(path));
    if (!matches.length) throw new AppError("not_found", "There is nothing at this address. See /docs for the API.");
    const route = matches.find((r) => r.method === req.method);
    if (!route) return answer(405, { error: { code: "method_not_allowed", message: `Use ${matches.map((m) => m.method).join(" or ")} here.` } }, { ...base, allow: matches.map((m) => m.method).join(", ") });
    const params = Object.fromEntries(route.names.map((n, i) => [n, route.pattern.exec(path)![i + 1]!]));
    const actor = route.open ? (undefined as unknown as Actor) : await authenticate(req);
    if (actor) await limit(`actor:${actor.id}`, 1200);
    const raw = req.method === "GET" || req.method === "DELETE" ? {} : await readBody(req);
    const run = () => route.run({ actor, params, req, query: parse(route.query ?? none, Object.fromEntries(url.searchParams)) as never, body: parse(route.body ?? none, raw) as never });
    const key = req.headers.get("idempotency-key");
    if (key && actor && route.storable) {
      const r = await once(actor, key, `${path}\n${JSON.stringify(raw)}`, async () => { const x = await run(); return { status: x.status ?? 200, body: x.body }; });
      return answer(r.status, r.body, { ...base, ...(r.repeated ? { "idempotent-replayed": "true" } : {}) });
    }
    const r = await run();
    if (r.raw) return new Response(r.raw as BodyInit, { status: 200, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff", ...base, ...r.headers } });
    return answer(r.status ?? 200, r.body, { ...base, ...r.headers });
  } catch (error) {
    const e = error instanceof AppError ? error : error instanceof z.ZodError ? new AppError("invalid_request", error.issues[0]!.message) : error instanceof InfraError
      ? new AppError(error.kind === "unavailable" ? "infrastructure_disconnected" : "infrastructure_error", error.message, { kind: error.kind, code: error.code }) : undefined;
    if (!e) log.error("request failed", { request: requestId, path, error });
    const shown = e ?? new AppError("internal", "Something went wrong on the server. Try again, and quote the request id if it keeps happening.");
    const retry: Record<string, string> = shown.code === "rate_limited" ? { "retry-after": String((shown.details as { retry_after: number }).retry_after) } : {};
    return answer(shown.status, { error: { code: shown.code, message: shown.message, details: shown.details, request_id: requestId } }, { ...base, ...retry });
  }
}
