import { db, json } from "../db/index.ts";
import { seal, sha256, unseal } from "../core/crypto.ts";
import { AppError } from "../core/errors.ts";
import { VirtaxAdapter, type ClusterInfo } from "../virtax/adapter.ts";
import { normalize } from "../virtax/errors.ts";
import { audit, requireOrgWide, require_, type Actor } from "./access.ts";

const open = new Map<string, VirtaxAdapter>();

interface Row { endpoint: string; api_key_enc: string; status: string; detail: string | null; build: string | null; totals: ClusterInfo | null; checked_at: Date | null }

const shared = () => (process.env.VIRTAX_API && process.env.VIRTAX_API_KEY ? { endpoint: process.env.VIRTAX_API, apiKey: process.env.VIRTAX_API_KEY } : undefined);

function adapter(endpoint: string, apiKey: string): VirtaxAdapter {
  const key = sha256(`${endpoint}\n${apiKey}`);
  let a = open.get(key);
  if (!a) open.set(key, (a = new VirtaxAdapter({ endpoint, apiKey })));
  return a;
}

/** Uses `a` for this endpoint and key from now on. The tests put a simulated cluster in with it. */
export const provide = (endpoint: string, apiKey: string, a: VirtaxAdapter): void => void open.set(sha256(`${endpoint}\n${apiKey}`), a);

/** The organization's own cluster, or else the server's shared one. */
export async function clusterOf(orgId: string): Promise<VirtaxAdapter> {
  const [row] = await db()<Row[]>`select * from virtax_connections where org_id = ${orgId}`;
  if (row) return adapter(row.endpoint, unseal(row.api_key_enc, `virtax:${orgId}`));
  const s = shared();
  if (s) return adapter(s.endpoint, s.apiKey);
  throw new AppError("infrastructure_disconnected", "No Virtax cluster is connected. Add one under Settings, Virtax.");
}

export async function closeClusters(): Promise<void> {
  await Promise.all([...open.values()].map((a) => a.close()));
  open.clear();
}

export interface ConnectionView { source: "organization" | "server" | "none"; endpoint: string | null; status: "connected" | "disconnected" | "unknown"; detail: string | null; cluster: ClusterInfo | null; checked_at: Date | null }

const last = new Map<string, { at: number; view: ConnectionView }>();

/** Asks the cluster itself, at most every few seconds per organization, so pages can poll this freely. */
export async function connection(orgId: string, fresh = false): Promise<ConnectionView> {
  const had = last.get(orgId);
  if (!fresh && had && Date.now() - had.at < 5_000) return had.view;
  const [row] = await db()<Row[]>`select * from virtax_connections where org_id = ${orgId}`;
  const s = shared();
  let view: ConnectionView;
  if (!row && !s) view = { source: "none", endpoint: null, status: "disconnected", detail: "No Virtax cluster is connected.", cluster: null, checked_at: null };
  else {
    const base = { source: row ? ("organization" as const) : ("server" as const), endpoint: row?.endpoint ?? s!.endpoint, checked_at: new Date() };
    try {
      view = { ...base, status: "connected", detail: null, cluster: await (await clusterOf(orgId)).info() };
    } catch (error) {
      view = { ...base, status: "disconnected", detail: error instanceof AppError ? error.message : normalize(error, "answer").message, cluster: null };
    }
    if (row) await db()`update virtax_connections set status = ${view.status}, detail = ${view.detail}, build = ${view.cluster?.build ?? row.build}, totals = ${view.cluster ? json(view.cluster) : null}, checked_at = now() where org_id = ${orgId}`;
  }
  last.set(orgId, { at: Date.now(), view });
  return view;
}

/** Stores a connection only after the cluster has answered with it. */
export async function setConnection(actor: Actor, input: { endpoint: string; api_key: string }): Promise<ConnectionView> {
  require_(actor, "admin");
  requireOrgWide(actor);
  const probe = new VirtaxAdapter({ endpoint: input.endpoint, apiKey: input.api_key, callTimeoutMs: 20_000 });
  try {
    await probe.info();
  } catch (error) {
    const e = normalize(error, "answer");
    throw new AppError(e.kind === "forbidden" ? "invalid_request" : "infrastructure_disconnected", e.kind === "forbidden" ? "The cluster refused this API key. Make a new one with vx key create." : `NIVRA can't reach this cluster. ${e.message}`);
  } finally {
    await probe.close();
  }
  const [live] = await db()<{ n: number; endpoint: string | null }[]>`select (select count(*)::int from virtax_resources where org_id = ${actor.orgId} and state = 'active') as n, (select endpoint from virtax_connections where org_id = ${actor.orgId}) as endpoint`;
  if (live!.n > 0 && live!.endpoint && live!.endpoint !== input.endpoint) throw new AppError("conflict", `NIVRA still has ${live!.n} resources on the current cluster. Destroy its environments, templates and checkpoints before you switch.`);
  await db()`insert into virtax_connections (org_id, endpoint, api_key_enc) values (${actor.orgId}, ${input.endpoint}, ${seal(input.api_key, `virtax:${actor.orgId}`)})
    on conflict (org_id) do update set endpoint = excluded.endpoint, api_key_enc = excluded.api_key_enc, updated_at = now()`;
  await audit(actor, "virtax.connect", { type: "organization", id: actor.orgId }, { endpoint: input.endpoint });
  return connection(actor.orgId, true);
}

export async function removeConnection(actor: Actor): Promise<void> {
  require_(actor, "admin");
  requireOrgWide(actor);
  const [live] = await db()<{ n: number }[]>`select count(*)::int as n from virtax_resources where org_id = ${actor.orgId} and state = 'active'`;
  if (live!.n > 0) throw new AppError("conflict", `NIVRA still has ${live!.n} resources on this cluster. Destroy its environments, templates and checkpoints first, or nothing will clean them up.`);
  await db()`delete from virtax_connections where org_id = ${actor.orgId}`;
  last.delete(actor.orgId);
  await audit(actor, "virtax.disconnect", { type: "organization", id: actor.orgId });
}
