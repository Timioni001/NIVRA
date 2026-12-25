import type { Db } from "../db/index.ts";
import { AppError } from "../core/errors.ts";

export interface Quotas { max_machines: number; max_cpus: number; max_memory_mb: number; max_timeout_s: number }
interface Need { machines: number; cpus: number; memory_mb: number }

export async function quotasOf(on: Db, orgId: string): Promise<Quotas> {
  const [q] = await on<Quotas[]>`select max_machines, max_cpus, max_memory_mb, max_timeout_s from organizations where id = ${orgId}`;
  return q!;
}

const inUse = async (on: Db, orgId: string): Promise<Need> => {
  const [u] = await on<Need[]>`select count(*)::int as machines, coalesce(sum(cpus), 0)::int as cpus, coalesce(sum(memory_mb), 0)::int as memory_mb from resource_usage where org_id = ${orgId} and ended_at is null`;
  return u!;
};

/** Refuses what could never run, before anything is queued. */
export function fits(q: Quotas, one: { cpus: number; memory_mb: number; timeout_s?: number }): void {
  if (one.cpus > q.max_cpus || one.memory_mb > q.max_memory_mb) throw new AppError("quota_exceeded", `One machine asks for ${one.cpus} CPU and ${one.memory_mb} MB. Your organization's limit is ${q.max_cpus} CPU and ${q.max_memory_mb} MB.`);
  if (one.timeout_s && one.timeout_s > q.max_timeout_s) throw new AppError("quota_exceeded", `The time limit is ${q.max_timeout_s} s for your organization. Lower the branch's time limit.`);
}

/**
 * Takes room for one machine by opening its usage record, or answers false when there is none now. The row lock on
 * the organization makes the check and the record one step, whatever number of workers ask at once.
 */
export async function reserve(on: Db, m: { usageId: string; orgId: string; projectId: string; ownerType: "environment" | "branch"; ownerId: string; cpus: number; memoryMb: number }): Promise<boolean> {
  const [q] = await on<Quotas[]>`select * from organizations where id = ${m.orgId} for update`;
  const [had] = await on`select 1 from resource_usage where owner_type = ${m.ownerType} and owner_id = ${m.ownerId} and ended_at is null`;
  if (had) return true;
  const u = await inUse(on, m.orgId);
  if (u.machines + 1 > q!.max_machines || u.cpus + m.cpus > q!.max_cpus || u.memory_mb + m.memoryMb > q!.max_memory_mb) return false;
  await on`insert into resource_usage (id, org_id, project_id, owner_type, owner_id, cpus, memory_mb) values (${m.usageId}, ${m.orgId}, ${m.projectId}, ${m.ownerType}, ${m.ownerId}, ${m.cpus}, ${m.memoryMb})`;
  return true;
}

export async function release(on: Db, ownerType: "environment" | "branch", ownerId: string, measured?: { cpu_seconds?: number; peak_memory_mb?: number } | null): Promise<void> {
  await on`update resource_usage set ended_at = now(), cpu_seconds = ${measured?.cpu_seconds ?? null}, peak_memory_mb = ${measured?.peak_memory_mb ?? null} where owner_type = ${ownerType} and owner_id = ${ownerId} and ended_at is null`;
}
