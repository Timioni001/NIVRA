import { json, type Db } from "../db/index.ts";
import { newId } from "../core/ids.ts";

export type JobType = "environment.provision" | "environment.stop" | "environment.start" | "environment.destroy" | "checkpoint.capture" | "checkpoint.delete" | "branch.run" | "branch.retry" | "branch.clean";

/** Adds a durable job in the caller's transaction. One open job per type and subject: asking twice is asking once. */
export async function enqueue(on: Db, job: { orgId: string; type: JobType; subject: string; payload?: Record<string, unknown>; delayMs?: number; maxAttempts?: number }): Promise<void> {
  await on`insert into jobs (id, org_id, type, subject_id, payload, run_at, max_attempts)
    values (${newId("job")}, ${job.orgId}, ${job.type}, ${job.subject}, ${json(job.payload ?? {})}, now() + ${(job.delayMs ?? 0) / 1000} * interval '1 second', ${job.maxAttempts ?? 5})
    on conflict do nothing`;
}
