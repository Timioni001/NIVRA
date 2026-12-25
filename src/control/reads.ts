import { db, type Sql } from "../db/index.ts";
import { notFound } from "../core/errors.ts";
import { artifactStore } from "../storage/index.ts";
import { owned, project, requireOrgWide, require_, type Actor } from "./access.ts";
import { connection } from "./cluster.ts";
import { quotasOf } from "./quotas.ts";

export interface Page { limit: number; cursor?: string; project_id?: string }
type Fragment = ReturnType<Sql>;

/** Ids sort by creation time, so the last id of a page is where the next one starts. */
async function paged<T extends { id: string }>(actor: Actor, page: Page, read: (scope: Fragment, limit: number) => PromiseLike<readonly unknown[]>): Promise<{ data: T[]; next_cursor: string | null }> {
  const sql = db();
  if (page.project_id) await project(actor, page.project_id);
  const only = page.project_id ?? actor.projectId;
  const rows = (await read(sql`p.org_id = ${actor.orgId} ${only ? sql`and p.id = ${only}` : sql``} ${page.cursor ? sql`and t.id < ${page.cursor}` : sql``}`, page.limit + 1)) as T[];
  const data = rows.slice(0, page.limit);
  return { data, next_cursor: rows.length > page.limit ? data.at(-1)!.id : null };
}

export async function listProjects(actor: Actor) {
  const sql = db();
  const data = await sql`select p.id, p.name, p.description, p.archived_at, p.created_at,
      (select count(*)::int from environments e where e.project_id = p.id and e.status not in ('DELETED','FAILED') and e.build_version_id is null) as environments,
      (select count(*)::int from executions x where x.project_id = p.id) as executions,
      (select max(at) from events v where v.project_id = p.id) as last_activity_at
    from projects p where p.org_id = ${actor.orgId} ${actor.projectId ? sql`and p.id = ${actor.projectId}` : sql``} order by p.archived_at is not null, p.created_at desc`;
  return { data, next_cursor: null };
}
export async function getProject(actor: Actor, id: string) {
  await project(actor, id);
  const { data } = await listProjects(actor);
  const policies = await db()`select id, name, mode, rules, created_at from network_policies where project_id = ${id} order by name`;
  const secrets = await db()`select name, updated_at from project_secrets where project_id = ${id} order by name`;
  return { ...data.find((p) => p.id === id), network_policies: policies, secrets };
}

const environmentColumns = () => db()`t.id, t.project_id, p.name as project_name, t.name, t.status, t.image, t.cpus, t.memory_mb, t.workdir, t.env, t.setup, jsonb_array_length(t.files) as file_count, t.network_policy_id, t.source_checkpoint_id, t.fork_group_id,
  t.build_version_id, t.ttl_at, t.machine_ref, t.machine, t.timings, t.error, t.created_at, t.ready_at, t.deleted_at,
  (select sum(extract(epoch from coalesce(u.ended_at, now()) - u.started_at))::float8 from resource_usage u where u.owner_id = t.id) as machine_seconds`;

export const listEnvironments = (actor: Actor, page: Page & { deleted?: boolean }) =>
  paged(actor, page, (scope, limit) => db()`select ${environmentColumns()} from environments t join projects p on p.id = t.project_id where ${scope} ${page.deleted ? db()`` : db()`and t.status <> 'DELETED'`} and t.build_version_id is null order by t.id desc limit ${limit}`);

export async function getEnvironment(actor: Actor, id: string) {
  await owned(actor, "environments", id);
  const [row] = await db()`select ${environmentColumns()}, n.name as network_policy_name, n.mode as network_policy_mode, c.name as source_checkpoint_name
    from environments t join projects p on p.id = t.project_id left join network_policies n on n.id = t.network_policy_id left join checkpoints c on c.id = t.source_checkpoint_id where t.id = ${id}`;
  const checkpoints = await db()`select id, name, origin, status, timings, created_at from checkpoints where environment_id = ${id} and status <> 'DELETED' order by id desc limit 50`;
  return { ...row, checkpoints, events: await eventsOf("environment", id) };
}

const eventsOf = (entity: string, id: string) => db()`select id, entity_type, entity_id, type, message, data, at from events where entity_type = ${entity} and entity_id = ${id} order by id desc limit 200`;

export const listTemplates = (actor: Actor, page: Page) =>
  paged(actor, page, (scope, limit) => db()`select t.id, t.project_id, p.name as project_name, t.name, t.description, t.created_at, v.id as version_id, v.version, v.status, v.base_image, v.cpus, v.memory_mb, v.error, v.checkpoint_id,
      (select max(version) from template_versions r where r.template_id = t.id and r.status = 'READY') as ready_version
    from templates t join projects p on p.id = t.project_id join lateral (select * from template_versions where template_id = t.id order by version desc limit 1) v on true
    where ${scope} and t.deleted_at is null order by t.id desc limit ${limit}`);

export async function getTemplate(actor: Actor, id: string) {
  const t = await owned<{ project_id: string; id: string; name: string; description: string; created_at: Date; deleted_at: Date | null }>(actor, "templates", id);
  if (t.deleted_at) throw notFound("template");
  const versions = await db()`select v.id, v.version, v.status, v.base_image, v.cpus, v.memory_mb, v.workdir, v.env, v.setup, v.checkpoint_id, v.error, v.created_at, v.ready_at, c.timings, e.timings as build_timings
    from template_versions v left join checkpoints c on c.id = v.checkpoint_id left join environments e on e.id = v.source_environment_id where v.template_id = ${id} order by v.version desc`;
  const events = await db()`select id, entity_type, entity_id, type, message, data, at from events where (entity_type = 'template' and entity_id = ${id}) or (entity_type = 'environment' and entity_id in (select source_environment_id from template_versions where template_id = ${id})) order by id desc limit 100`;
  return { id: t.id, project_id: t.project_id, name: t.name, description: t.description, created_at: t.created_at, versions, events };
}

export const listCheckpoints = (actor: Actor, page: Page) =>
  paged(actor, page, (scope, limit) => db()`select t.id, t.project_id, p.name as project_name, t.name, t.origin, t.status, t.parent_id, t.environment_id, t.branch_id, t.cpus, t.memory_mb, t.timings, t.error, t.created_at, t.ready_at
    from checkpoints t join projects p on p.id = t.project_id where ${scope} and t.status <> 'DELETED' order by t.id desc limit ${limit}`);

export async function getCheckpoint(actor: Actor, id: string) {
  await owned(actor, "checkpoints", id);
  const [row] = await db()`select t.id, t.project_id, p.name as project_name, t.name, t.origin, t.status, t.parent_id, par.name as parent_name, t.environment_id, env.name as environment_name, t.branch_id, b.label as branch_label, b.execution_id,
      t.machine_ref, t.point_ref, t.boot_disk_ref, t.template_version_id, v.version as template_version, tpl.name as template_name, tpl.id as template_id, t.cpus, t.memory_mb, t.metadata, t.timings, t.error, t.created_at, t.ready_at
    from checkpoints t join projects p on p.id = t.project_id left join checkpoints par on par.id = t.parent_id left join environments env on env.id = t.environment_id left join execution_branches b on b.id = t.branch_id
    left join template_versions v on v.id = t.template_version_id left join templates tpl on tpl.id = v.template_id where t.id = ${id}`;
  const environments = await db()`select id, name, status, created_at from environments where source_checkpoint_id = ${id} and status <> 'DELETED' order by id desc limit 100`;
  const executions = await db()`select id, name, status, created_at from executions where checkpoint_id = ${id} order by id desc limit 100`;
  return { ...row, environments, executions, events: await eventsOf("checkpoint", id) };
}

const branchSummary = () => db()`(select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'name', b.name, 'status', b.status, 'outcome', b.outcome) order by b.label), '[]') from execution_branches b where b.execution_id = t.id) as branches`;

export const listExecutions = (actor: Actor, page: Page) =>
  paged(actor, page, (scope, limit) => db()`select t.id, t.project_id, p.name as project_name, t.name, t.status, t.source_kind, t.source_id, t.source_label, t.checkpoint_id, t.parent_execution_id, t.created_at, t.started_at, t.finished_at, ${branchSummary()}
    from executions t join projects p on p.id = t.project_id where ${scope} order by t.id desc limit ${limit}`);

const branchColumns = () => db()`b.id, b.execution_id, b.project_id, b.label, b.name, b.task, b.agent, b.status, b.outcome, b.cpus, b.memory_mb, b.timeout_s, b.attempt, b.max_attempts, b.checkpoint_mode, b.network_policy_id, b.machine_ref, b.machine,
  b.cancel_requested, b.exit_code, b.result, b.measured, b.timings, b.error, b.created_at, b.started_at, b.deadline_at, b.finished_at,
  (select count(*)::int from artifacts a where a.branch_id = b.id) as artifact_count, (select coalesce(max(seq), 0)::int from execution_logs l where l.branch_id = b.id) as log_lines,
  (select c.id from checkpoints c where c.branch_id = b.id and c.status = 'READY' order by c.id desc limit 1) as checkpoint_id`;

export async function getExecution(actor: Actor, id: string) {
  await owned(actor, "executions", id);
  const sql = db();
  const [row] = await sql`select t.id, t.project_id, p.name as project_name, t.name, t.status, t.source_kind, t.source_id, t.source_label, t.checkpoint_id, c.name as checkpoint_name, c.status as checkpoint_status, c.timings as checkpoint_timings,
      t.template_version_id, t.parent_execution_id, par.name as parent_execution_name, t.config, t.created_at, t.started_at, t.finished_at, u.name as created_by
    from executions t join projects p on p.id = t.project_id left join checkpoints c on c.id = t.checkpoint_id left join executions par on par.id = t.parent_execution_id left join users u on u.id = t.created_by where t.id = ${id}`;
  const [branches, events, children] = await Promise.all([
    sql`select ${branchColumns()} from execution_branches b where b.execution_id = ${id} order by b.label`,
    sql`select id, entity_type, entity_id, type, message, data, at from events where (entity_type = 'execution' and entity_id = ${id}) or (entity_type = 'branch' and entity_id in (select id from execution_branches where execution_id = ${id})) or (entity_type = 'checkpoint' and entity_id = ${row!.checkpoint_id}) order by id desc limit 300`,
    sql`select id, name, status, created_at from executions where parent_execution_id = ${id} order by id desc limit 50`,
  ]);
  return { ...row, branches, events, children };
}

export async function getBranch(actor: Actor, id: string) {
  await owned(actor, "execution_branches", id);
  const [b] = await db()`select ${branchColumns()} from execution_branches b where b.id = ${id}`;
  return b;
}

/** Lines after `after`. With `wait`, holds the answer until there are new lines, the branch has ended, or the time is up. */
export async function readLogs(actor: Actor, branchId: string, q: { after: number; limit: number; wait: number }, signal?: AbortSignal) {
  await owned(actor, "execution_branches", branchId);
  const until = Date.now() + q.wait * 1000;
  for (;;) {
    // The state is read before the lines: once it says finished, the lines that follow are all of them.
    const [b] = await db()<{ outcome: string | null }[]>`select outcome from execution_branches where id = ${branchId}`;
    const lines = await db()<{ seq: number }[]>`select seq, attempt, stream, line, at from execution_logs where branch_id = ${branchId} and seq > ${q.after} order by seq limit ${q.limit}`;
    if (lines.length || b!.outcome || Date.now() >= until || signal?.aborted) return { lines, next: lines.at(-1)?.seq ?? q.after, finished: Boolean(b!.outcome) && lines.length < q.limit };
    await new Promise((r) => setTimeout(r, 400));
  }
}

export const listForks = (actor: Actor, page: Page) =>
  paged(actor, page, (scope, limit) => db()`select t.id, t.project_id, p.name as project_name, t.name, t.checkpoint_id, c.name as checkpoint_name, t.created_at,
      (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'status', e.status) order by e.id), '[]') from environments e where e.fork_group_id = t.id) as environments
    from fork_groups t join projects p on p.id = t.project_id left join checkpoints c on c.id = t.checkpoint_id where ${scope} order by t.id desc limit ${limit}`);

export async function getFork(actor: Actor, id: string) {
  await owned(actor, "fork_groups", id);
  const [row] = await db()`select t.id, t.project_id, p.name as project_name, t.name, t.checkpoint_id, c.name as checkpoint_name, c.status as checkpoint_status, t.created_at from fork_groups t join projects p on p.id = t.project_id left join checkpoints c on c.id = t.checkpoint_id where t.id = ${id}`;
  const environments = await db()`select ${environmentColumns()} from environments t join projects p on p.id = t.project_id where t.fork_group_id = ${id} order by t.id`;
  return { ...row, environments };
}

export const listArtifacts = (actor: Actor, page: Page & { execution_id?: string; branch_id?: string }) =>
  paged(actor, page, (scope, limit) => db()`select t.id, t.project_id, p.name as project_name, t.execution_id, x.name as execution_name, t.branch_id, b.label as branch_label, t.attempt, t.path, t.kind, t.size, t.sha256, t.created_at
    from artifacts t join projects p on p.id = t.project_id join executions x on x.id = t.execution_id join execution_branches b on b.id = t.branch_id
    where ${scope} ${page.execution_id ? db()`and t.execution_id = ${page.execution_id}` : db()``} ${page.branch_id ? db()`and t.branch_id = ${page.branch_id}` : db()``} order by t.id desc limit ${limit}`);

export async function readArtifact(actor: Actor, id: string): Promise<{ path: string; data: Uint8Array }> {
  const a = await owned<{ project_id: string; path: string; storage_key: string }>(actor, "artifacts", id);
  const data = await artifactStore().get(a.storage_key);
  if (!data) throw notFound("artifact's content");
  return { path: a.path, data };
}

export async function usage(actor: Actor, days: number) {
  const sql = db();
  const mine = sql`u.org_id = ${actor.orgId} ${actor.projectId ? sql`and u.project_id = ${actor.projectId}` : sql``}`;
  const secs = sql`extract(epoch from coalesce(u.ended_at, now()) - u.started_at)`;
  const sums = sql`count(*)::int as machines, coalesce(sum(${secs}), 0)::float8 as machine_seconds, coalesce(sum(${secs} * u.cpus), 0)::float8 as cpu_seconds_reserved, sum(u.cpu_seconds)::float8 as cpu_seconds_used, coalesce(sum(${secs} * u.memory_mb / 1024.0), 0)::float8 as memory_gb_seconds`;
  const since = sql`u.started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc' - ${days - 1} * interval '1 day'`;
  const [[totals], daily, projects, [now], quotas] = await Promise.all([
    sql`select ${sums} from resource_usage u where ${mine} and ${since}`,
    sql`select to_char(d, 'YYYY-MM-DD') as day, coalesce(x.machines, 0) as machines, coalesce(x.machine_seconds, 0) as machine_seconds, coalesce(x.cpu_seconds_reserved, 0) as cpu_seconds_reserved
      from generate_series(date_trunc('day', now() at time zone 'utc') - ${days - 1} * interval '1 day', date_trunc('day', now() at time zone 'utc'), interval '1 day') d
      left join (select date_trunc('day', u.started_at at time zone 'utc') as day, ${sums} from resource_usage u where ${mine} group by 1) x on x.day = d order by d`,
    sql`select p.id, p.name, ${sums} from resource_usage u join projects p on p.id = u.project_id where ${mine} and ${since} group by p.id order by machine_seconds desc`,
    sql`select count(*)::int as machines, coalesce(sum(cpus), 0)::int as cpus, coalesce(sum(memory_mb), 0)::int as memory_mb from resource_usage u where ${mine} and u.ended_at is null`,
    quotasOf(sql, actor.orgId),
  ]);
  return { days, totals, daily, projects, now, quotas };
}

export async function overview(actor: Actor) {
  const sql = db();
  const scope = sql`p.org_id = ${actor.orgId} ${actor.projectId ? sql`and p.id = ${actor.projectId}` : sql``}`;
  const [virtax, [counts], executions, events, [w], u] = await Promise.all([
    connection(actor.orgId),
    sql`select (select count(*)::int from projects p where ${scope} and p.archived_at is null) as projects,
      (select count(*)::int from environments e join projects p on p.id = e.project_id where ${scope} and e.status = 'READY') as environments_ready,
      (select count(*)::int from execution_branches b join projects p on p.id = b.project_id where ${scope} and b.outcome is null) as branches_active,
      (select count(*)::int from checkpoints c join projects p on p.id = c.project_id where ${scope} and c.status = 'READY') as checkpoints,
      (select count(*)::int from templates t join projects p on p.id = t.project_id where ${scope} and t.deleted_at is null) as templates,
      (select count(*)::int from executions x join projects p on p.id = x.project_id where ${scope}) as executions`,
    listExecutions(actor, { limit: 6 }),
    listEvents(actor, { limit: 12 }),
    sql`select count(*)::int as n from worker_heartbeats where seen_at > now() - interval '45 seconds'`,
    usage(actor, 14),
  ]);
  // A project key sees whether the cluster answers, not where it is.
  const seen = actor.projectId ? { ...virtax, endpoint: null } : virtax;
  return { virtax: seen, workers: w!.n, counts, executions: executions.data, events: events.data, usage: u };
}

export async function listEvents(actor: Actor, page: { limit: number; cursor?: string }) {
  const sql = db();
  const rows = await sql`select id, project_id, entity_type, entity_id, type, message, data, at from events where org_id = ${actor.orgId} ${actor.projectId ? sql`and project_id = ${actor.projectId}` : sql``} ${page.cursor ? sql`and id < ${Number(page.cursor) || 0}` : sql``} order by id desc limit ${page.limit + 1}`;
  const data = rows.slice(0, page.limit);
  return { data, next_cursor: rows.length > page.limit ? String(data.at(-1)!.id) : null };
}

export async function listAudit(actor: Actor, page: { limit: number; cursor?: string }) {
  require_(actor, "admin");
  requireOrgWide(actor);
  const rows = await db()`select id, actor_type, actor_name, action, target_type, target_id, data, at from audit_events where org_id = ${actor.orgId} ${page.cursor ? db()`and id < ${Number(page.cursor) || 0}` : db()``} order by id desc limit ${page.limit + 1}`;
  const data = rows.slice(0, page.limit);
  return { data, next_cursor: rows.length > page.limit ? String(data.at(-1)!.id) : null };
}
