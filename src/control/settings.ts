import { seal } from "../core/crypto.ts";
import { AppError, conflict, notFound } from "../core/errors.ts";
import { newId } from "../core/ids.ts";
import { db } from "../db/index.ts";
import { audit, requireOrgWide, require_, type Actor } from "./access.ts";
import { connection } from "./cluster.ts";
import type { Quotas } from "./quotas.ts";

export async function listProviders(actor: Actor) {
  requireOrgWide(actor);
  return db()`select id, name, kind, base_url, model, created_at from model_providers where org_id = ${actor.orgId} order by name`;
}

export async function createProvider(actor: Actor, input: { name: string; kind: string; base_url: string; model: string; api_key: string }) {
  require_(actor, "admin");
  requireOrgWide(actor);
  const id = newId("mdl");
  const [row] = await db()`insert into model_providers (id, org_id, name, kind, base_url, model, key_enc) values (${id}, ${actor.orgId}, ${input.name}, ${input.kind}, ${input.base_url}, ${input.model}, ${seal(input.api_key, `provider:${id}`)})
    on conflict (org_id, name) do nothing returning id, name, kind, base_url, model, created_at`;
  if (!row) throw conflict("You already have a model provider with this name.");
  await audit(actor, "model_provider.create", { type: "model_provider", id }, { name: input.name, model: input.model });
  return row;
}

export async function removeProvider(actor: Actor, id: string): Promise<void> {
  require_(actor, "admin");
  requireOrgWide(actor);
  if (!(await db()`delete from model_providers where id = ${id} and org_id = ${actor.orgId} returning id`).length) throw notFound("model provider");
  await audit(actor, "model_provider.remove", { type: "model_provider", id });
}

export async function setQuotas(actor: Actor, q: Quotas): Promise<Quotas> {
  require_(actor, "owner");
  requireOrgWide(actor);
  if ((await connection(actor.orgId)).source === "server") throw new AppError("forbidden", "This server's operator shares one cluster with every organization and sets the limits. Connect your own cluster to set yours.");
  const [row] = await db()<Quotas[]>`update organizations set max_machines = ${q.max_machines}, max_cpus = ${q.max_cpus}, max_memory_mb = ${q.max_memory_mb}, max_timeout_s = ${q.max_timeout_s} where id = ${actor.orgId} returning max_machines, max_cpus, max_memory_mb, max_timeout_s`;
  await audit(actor, "quotas.set", { type: "organization", id: actor.orgId }, { ...q });
  return row!;
}
