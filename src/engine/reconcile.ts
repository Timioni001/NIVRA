import { clusterOf } from "../control/cluster.ts";
import { event } from "../control/access.ts";
import { enqueue, type JobType } from "../control/jobs.ts";
import { log } from "../core/log.ts";
import { db } from "../db/index.ts";
import type { Labelled } from "../virtax/adapter.ts";
import { ownerOf } from "./context.ts";

const LOCK = 0x6e767261;
const ORDER = ["machine", "point", "disk", "network"];

/** Brings the records, the jobs and the cluster back in line. One worker does it at a time. */
export async function reconcile(): Promise<void> {
  const held = await db().reserve();
  try {
    const [l] = await held<{ ok: boolean }[]>`select pg_try_advisory_lock(${LOCK}) as ok`;
    if (!l!.ok) return;
    try {
      await housekeeping();
      await expire();
      await revive();
      const orgs = await db()<{ org_id: string }[]>`select distinct org_id from virtax_resources where state = 'active' union select org_id from virtax_connections`;
      for (const { org_id } of orgs) {
        try {
          await compare(org_id);
        } catch (error) {
          log.warn("could not compare with the cluster", { org: org_id, error });
        }
      }
    } finally {
      await held`select pg_advisory_unlock(${LOCK})`;
    }
  } finally {
    held.release();
  }
}

async function housekeeping(): Promise<void> {
  await db()`delete from sessions where expires_at < now()`;
  await db()`delete from idempotency_keys where created_at < now() - interval '24 hours'`;
  await db()`delete from rate_limits where window_start < now() - interval '10 minutes'`;
  await db()`delete from jobs where status = 'done' and finished_at < now() - interval '7 days'`;
  await db()`delete from worker_heartbeats where seen_at < now() - interval '5 minutes'`;
}

async function expire(): Promise<void> {
  const due = await db()<{ id: string; name: string; project_id: string; org_id: string }[]>`
    update environments e set status = 'DELETING' from projects p where p.id = e.project_id and e.ttl_at < now() and e.status in ('READY','STOPPED') returning e.id, e.name, e.project_id, p.org_id`;
  for (const e of due) await event(db(), { orgId: e.org_id, projectId: e.project_id, entity: "environment", id: e.id, type: "expired", message: `${e.name} reached its time to live` });
}

/** Whatever is part of the way through something and has no open job gets one. */
async function revive(): Promise<void> {
  const environment: Record<string, JobType> = { CREATED: "environment.provision", PROVISIONING: "environment.provision", STOPPING: "environment.stop", STARTING: "environment.start", DELETING: "environment.destroy" };
  const lost = await db()<{ id: string; org_id: string; type: JobType }[]>`
    select e.id, p.org_id, case e.status ${db().unsafe(Object.entries(environment).map(([s, t]) => `when '${s}' then '${t}'`).join(" "))} end as type from environments e join projects p on p.id = e.project_id where e.status = any(${Object.keys(environment)})
    union all select e.id, p.org_id, 'environment.destroy' from environments e join projects p on p.id = e.project_id where e.status = 'FAILED' and exists (select 1 from resource_usage u where u.owner_id = e.id and u.ended_at is null)
    union all select c.id, p.org_id, case c.status when 'CAPTURING' then 'checkpoint.capture' else 'checkpoint.delete' end from checkpoints c join projects p on p.id = c.project_id where c.status = 'DELETING' or (c.status = 'CAPTURING' and c.branch_id is null)
    union all select b.id, p.org_id, case when b.outcome is null then 'branch.run' else 'branch.clean' end from execution_branches b join projects p on p.id = b.project_id where b.status <> 'CLEANED'
      and not exists (select 1 from jobs j where j.subject_id = b.id and j.type = 'branch.retry' and j.status in ('queued','running'))`;
  for (const l of lost) await enqueue(db(), { orgId: l.org_id, type: l.type, subject: l.id, maxAttempts: 20 });
}

/** Whether NIVRA still has a use for a resource, by the record that owns it. */
async function wanted(owner: string, op: string): Promise<boolean> {
  if (owner.startsWith("env_")) return (await db()`select 1 from environments where id = ${owner} and status not in ('DELETED','FAILED','DELETING')`).length > 0;
  if (owner.startsWith("cpt_")) return (await db()`select 1 from checkpoints where id = ${owner} and status in ('CAPTURING','READY')`).length > 0;
  if (owner.startsWith("brn_")) return (await db()`select 1 from execution_branches where id = ${owner} and outcome is null and attempt = ${Number(op.split(".")[1]) || 0}`).length > 0;
  return true; // Not a key NIVRA makes. Leave it alone.
}

export async function compare(orgId: string): Promise<{ orphans: Labelled[]; missing: string[] }> {
  // Records first: anything made after this read is newer than the listing and can't be mistaken for missing.
  const known = await db()<{ ref: string; kind: string; owner_type: string; owner_id: string }[]>`select ref, kind, owner_type, owner_id from virtax_resources where org_id = ${orgId} and state = 'active'`;
  const virtax = await clusterOf(orgId);
  const live = await virtax.listOwned(orgId);

  const orphans: Labelled[] = [];
  for (const r of [...live].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))) {
    if (!r.opKey || (await wanted(ownerOf(r.opKey), r.opKey))) continue;
    const [busy] = await db()`select 1 from jobs where subject_id = ${ownerOf(r.opKey)} and status in ('queued','running')`;
    if (busy) continue;
    orphans.push(r);
    log.warn("removing a resource nothing owns any more", { org: orgId, kind: r.kind, ref: r.ref, op: r.opKey });
    await virtax.remove(r.kind, r.ref);
    await db()`update virtax_resources set state = 'removed', removed_at = now() where org_id = ${orgId} and ref = ${r.ref}`;
  }

  const missing = known.filter((k) => !live.some((l) => l.ref === k.ref));
  for (const m of missing) {
    // Read once more by itself before anything is declared lost.
    const there = m.kind === "machine" ? await virtax.machine(m.ref) : m.kind === "point" ? await virtax.point(m.ref) : undefined;
    if (there) continue;
    const [was] = await db()`update virtax_resources set state = 'missing', removed_at = now() where org_id = ${orgId} and ref = ${m.ref} and state = 'active' returning id`;
    if (!was) continue;
    if (m.kind === "machine" && m.owner_type === "environment") {
      const [e] = await db()<{ id: string; project_id: string }[]>`update environments set status = 'FAILED', error = 'Its machine is no longer on the cluster. Someone removed it outside NIVRA.' where id = ${m.owner_id} and status in ('READY','STOPPED') returning id, project_id`;
      if (e) {
        await event(db(), { orgId, projectId: e.project_id, entity: "environment", id: e.id, type: "lost", message: "The machine is no longer on the cluster" });
        await enqueue(db(), { orgId, type: "environment.destroy", subject: e.id, maxAttempts: 50 });
      }
    }
    if (m.kind === "point") {
      const [c] = await db()<{ id: string; project_id: string }[]>`update checkpoints set status = 'FAILED', error = 'Its point is no longer on the cluster. Someone removed it outside NIVRA.' where id = ${m.owner_id} and status = 'READY' returning id, project_id`;
      if (c) {
        await db()`update template_versions set status = 'FAILED', error = 'Its checkpoint was lost' where checkpoint_id = ${c.id} and status = 'READY'`;
        await event(db(), { orgId, projectId: c.project_id, entity: "checkpoint", id: c.id, type: "lost", message: "The point is no longer on the cluster" });
      }
    }
  }
  return { orphans, missing: missing.map((m) => m.ref) };
}
