import { db, json } from "../db/index.ts";
import { seal } from "../core/crypto.ts";
import { conflict, notFound } from "../core/errors.ts";
import { newId } from "../core/ids.ts";
import type { EgressPolicy, EgressRule } from "../virtax/adapter.ts";
import { audit, event, owned, project, requireOrgWide, require_, type Actor } from "./access.ts";

const unique = (error: unknown) => (error as { code?: string }).code === "23505";

export async function createProject(actor: Actor, input: { name: string; description: string }) {
  require_(actor, "developer");
  requireOrgWide(actor);
  const id = newId("prj");
  try {
    return await db().begin(async (tx) => {
      const [row] = await tx`insert into projects (id, org_id, name, description) values (${id}, ${actor.orgId}, ${input.name}, ${input.description}) returning *`;
      await audit(actor, "project.create", { type: "project", id }, { name: input.name }, tx);
      await event(tx, { orgId: actor.orgId, projectId: id, entity: "project", id, type: "created", message: `Project ${input.name} created` });
      return row!;
    });
  } catch (error) {
    if (unique(error)) throw conflict("You already have a project with this name.");
    throw error;
  }
}

export async function updateProject(actor: Actor, id: string, input: { name?: string; description?: string; archived?: boolean }) {
  require_(actor, "developer");
  const row = await project(actor, id);
  if (input.archived) {
    const [open] = await db()<{ n: number }[]>`select (select count(*) from environments where project_id = ${id} and status <> 'DELETED')::int + (select count(*) from execution_branches where project_id = ${id} and status <> 'CLEANED')::int as n`;
    if (open!.n > 0) throw conflict("Destroy this project's environments and let its executions finish before you archive it.");
  }
  try {
    const [next] = await db()`update projects set name = ${input.name ?? row.name}, description = ${input.description ?? row.description},
      archived_at = ${input.archived === undefined ? row.archived_at : input.archived ? new Date() : null} where id = ${id} returning *`;
    await audit(actor, "project.update", { type: "project", id }, input);
    return next!;
  } catch (error) {
    if (unique(error)) throw conflict("You already have a project with this name.");
    throw error;
  }
}

export async function listSecrets(actor: Actor, projectId: string) {
  await project(actor, projectId);
  return db()`select name, updated_at from project_secrets where project_id = ${projectId} order by name`;
}
export async function setSecret(actor: Actor, projectId: string, name: string, value: string): Promise<void> {
  await project(actor, projectId, { write: true });
  await db()`insert into project_secrets (project_id, name, value_enc) values (${projectId}, ${name}, ${seal(value, `secret:${projectId}:${name}`)})
    on conflict (project_id, name) do update set value_enc = excluded.value_enc, updated_at = now()`;
  await audit(actor, "secret.set", { type: "project", id: projectId }, { name });
}
export async function removeSecret(actor: Actor, projectId: string, name: string): Promise<void> {
  await project(actor, projectId, { write: true });
  if (!(await db()`delete from project_secrets where project_id = ${projectId} and name = ${name} returning name`).length) throw notFound("secret");
  await audit(actor, "secret.remove", { type: "project", id: projectId }, { name });
}

export async function createPolicy(actor: Actor, input: { project_id: string; name: string; mode: EgressPolicy["mode"]; rules: EgressRule[] }) {
  await project(actor, input.project_id, { write: true });
  // Letting code reach everything is an admin's decision.
  if (input.mode === "open") require_(actor, "admin");
  const id = newId("pol");
  try {
    const [row] = await db()`insert into network_policies (id, project_id, name, mode, rules) values (${id}, ${input.project_id}, ${input.name}, ${input.mode}, ${json(input.mode === "allowlist" ? input.rules : [])}) returning *`;
    await audit(actor, "network_policy.create", { type: "network_policy", id }, { mode: input.mode });
    return row!;
  } catch (error) {
    if (unique(error)) throw conflict("This project already has a network policy with this name.");
    throw error;
  }
}
export async function deletePolicy(actor: Actor, id: string): Promise<void> {
  await owned(actor, "network_policies", id, { write: true });
  const [used] = await db()`select 1 from environments where network_policy_id = ${id} and status <> 'DELETED' union all select 1 from execution_branches where network_policy_id = ${id} and status <> 'CLEANED' limit 1`;
  if (used) throw conflict("A running machine uses this policy. Destroy it or give it another policy first.");
  await db()`delete from network_policies where id = ${id}`;
  await audit(actor, "network_policy.delete", { type: "network_policy", id });
}

/** No policy means no way out. */
export async function egressOf(policyId: string | null): Promise<EgressPolicy> {
  if (!policyId) return { mode: "none", rules: [] };
  const [p] = await db()<{ mode: EgressPolicy["mode"]; rules: EgressRule[] }[]>`select mode, rules from network_policies where id = ${policyId}`;
  return p ?? { mode: "none", rules: [] };
}
