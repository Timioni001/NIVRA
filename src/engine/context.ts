import { db } from "../db/index.ts";
import { newId } from "../core/ids.ts";
import type { Labelled, ResourceKind, VirtaxAdapter } from "../virtax/adapter.ts";

export interface Job { id: string; org_id: string; type: string; subject_id: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }

/** `again` puts the job back without counting an attempt: it is waiting, not failing. */
export type Step = void | { again: number };

export interface Ctx {
  job: Job;
  orgId: string;
  /** Aborted when this worker loses the job or is asked to stop. */
  signal: AbortSignal;
  virtax(): Promise<VirtaxAdapter>;
}

export interface Handler {
  run(ctx: Ctx): Promise<Step>;
  /** Called once, when the job will not be tried again. Only touches the database, so it works while the cluster is away. */
  failed(orgId: string, subjectId: string, message: string): Promise<void>;
}

/** A failure that trying again cannot change. */
export class Permanent extends Error {}

export type OwnerType = "environment" | "branch" | "checkpoint";

export async function record(orgId: string, projectId: string, owner: { type: OwnerType; id: string }, kind: ResourceKind, ref: string, opKey: string): Promise<void> {
  await db()`insert into virtax_resources (id, org_id, project_id, kind, ref, op_key, owner_type, owner_id)
    values (${newId("res")}, ${orgId}, ${projectId}, ${kind}, ${ref}, ${opKey}, ${owner.type}, ${owner.id}) on conflict (org_id, ref) do update set state = 'active', removed_at = null`;
}

const ORDER: ResourceKind[] = ["machine", "point", "disk", "network"];

/** Removes everything one owner has on the cluster, including what was made just before a crash and never written down. */
export async function sweep(virtax: VirtaxAdapter, orgId: string, owner: { type: OwnerType; id: string }): Promise<void> {
  const known = await db()<Labelled[]>`select kind, ref, op_key as "opKey" from virtax_resources where org_id = ${orgId} and owner_type = ${owner.type} and owner_id = ${owner.id} and state = 'active'`;
  const live = (await virtax.listOwned(orgId)).filter((r) => ownerOf(r.opKey) === owner.id);
  const all = new Map([...live, ...known].map((r) => [r.ref, r]));
  for (const kind of ORDER) {
    for (const r of [...all.values()].filter((x) => x.kind === kind)) {
      await virtax.remove(kind, r.ref);
      await db()`update virtax_resources set state = 'removed', removed_at = now() where org_id = ${orgId} and ref = ${r.ref}`;
    }
  }
}

/** Operation keys are `<owner id>.<attempt>.<part>`. */
export const opKey = (ownerId: string, attempt: number, part: string) => `${ownerId}.${attempt}.${part}`;
export const ownerOf = (key: string) => key.split(".")[0]!;

export const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((done) => {
  if (signal?.aborted) return done();
  const t = setTimeout(end, ms);
  function end() { clearTimeout(t); signal?.removeEventListener("abort", end); done(); }
  signal?.addEventListener("abort", end, { once: true });
});

/** Measured with the worker's monotonic clock. */
export async function timed<T>(into: Record<string, number>, name: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const value = await run();
  into[name] = Math.round(performance.now() - start);
  return value;
}
