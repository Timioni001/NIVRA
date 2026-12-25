import { db, json, type Db } from "../db/index.ts";
import { AppError, notFound } from "../core/errors.ts";

export type Role = "owner" | "admin" | "developer" | "viewer";
export interface Actor { type: "user" | "api_key"; id: string; userId: string; orgId: string; role: Role; name: string; projectId?: string }

const RANK: Record<Role, number> = { viewer: 0, developer: 1, admin: 2, owner: 3 };
const NEEDS: Record<Role, string> = { viewer: "read access", developer: "the developer role", admin: "the admin role", owner: "the owner role" };

export function require_(actor: Actor, role: Role): void {
  if (RANK[actor.role] < RANK[role]) throw new AppError("forbidden", `This needs ${NEEDS[role]}. You have the ${actor.role} role. Ask an admin of your organization to change it.`);
}
export const outranks = (actor: Actor, role: Role) => RANK[actor.role] >= RANK[role];

/** Organization-wide settings are out of reach for a key that was made for one project. */
export function requireOrgWide(actor: Actor): void {
  if (actor.projectId) throw new AppError("forbidden", "This API key works in one project only. Use an organization-wide key.");
}

export interface ProjectRow { id: string; org_id: string; name: string; description: string; archived_at: Date | null; created_at: Date }

/** The one gate to a project. Someone else's project answers exactly as one that does not exist. */
export async function project(actor: Actor, projectId: string, options: { write?: boolean } = {}, on: Db = db()): Promise<ProjectRow> {
  const [row] = await on<ProjectRow[]>`select * from projects where id = ${projectId} and org_id = ${actor.orgId}`;
  if (!row || (actor.projectId && actor.projectId !== row.id)) throw notFound("project");
  if (options.write) {
    require_(actor, "developer");
    if (row.archived_at) throw new AppError("conflict", "This project is archived. Restore it before you make changes.");
  }
  return row;
}

type Owned = "environments" | "templates" | "executions" | "execution_branches" | "checkpoints" | "artifacts" | "network_policies" | "fork_groups";
const NOUN: Record<Owned, string> = { environments: "environment", templates: "template", executions: "execution", execution_branches: "branch", checkpoints: "checkpoint", artifacts: "artifact", network_policies: "network policy", fork_groups: "fork" };

/** Reads one row that belongs to a project, checking the project on the way. */
export async function owned<T extends { project_id: string }>(actor: Actor, table: Owned, id: string, options: { write?: boolean } = {}, on: Db = db()): Promise<T> {
  const [row] = await on<T[]>`
    select t.* from ${on(table)} t join projects p on p.id = t.project_id
    where t.id = ${id} and p.org_id = ${actor.orgId} ${actor.projectId ? on`and p.id = ${actor.projectId}` : on``}`;
  if (!row) throw notFound(NOUN[table]);
  if (options.write) await project(actor, row.project_id, options, on);
  return row;
}

export async function audit(actor: Actor | { orgId: string; system: string }, action: string, target?: { type: string; id: string }, data: Record<string, unknown> = {}, on: Db = db()): Promise<void> {
  const who = "system" in actor ? { type: "system", id: null, name: actor.system } : { type: actor.type, id: actor.id, name: actor.name };
  await on`insert into audit_events (org_id, actor_type, actor_id, actor_name, action, target_type, target_id, data)
    values (${actor.orgId}, ${who.type}, ${who.id}, ${who.name}, ${action}, ${target?.type ?? null}, ${target?.id ?? null}, ${json(data)})`;
}

export async function event(on: Db, e: { orgId: string; projectId?: string | null; entity: string; id: string; type: string; message: string; data?: Record<string, unknown> }): Promise<void> {
  await on`insert into events (org_id, project_id, entity_type, entity_id, type, message, data)
    values (${e.orgId}, ${e.projectId ?? null}, ${e.entity}, ${e.id}, ${e.type}, ${e.message}, ${json(e.data ?? {})})`;
}
