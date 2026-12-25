import type { Branch } from "@nivra/sdk";

export interface Phase { key: "queue" | "fork" | "run" | "collect" | "checkpoint"; label: string; start: number; length: number; live: boolean }

/** What a branch spent its time on, in milliseconds since the execution was submitted. Every length is measured; the last one grows while it is under way. */
export function phases(b: Branch, submitted: string, now: number): Phase[] {
  const t = b.timings;
  const out: Phase[] = [];
  let at = 0;
  const add = (key: Phase["key"], label: string, length: number | undefined) => { if (length !== undefined) { out.push({ key, label, start: at, length, live: false }); at += length; } };
  add("queue", "Waiting for room", t.queued_ms);
  add("fork", "Forking its machine", t.fork_ms === undefined ? undefined : t.fork_ms + (t.deliver_ms ?? 0));
  if (b.started_at && t.run_ms !== undefined) {
    at = Math.max(at, new Date(b.started_at).getTime() - new Date(submitted).getTime());
    add("run", "Running the task", t.run_ms);
    add("collect", "Collecting the results", t.artifacts_ms);
    add("checkpoint", "Capturing a checkpoint", t.checkpoint_ms);
  }
  if (!b.outcome) {
    const LIVE: Partial<Record<Branch["status"], [Phase["key"], string]>> = { QUEUED: ["queue", "Waiting for room"], PROVISIONING: ["fork", "Forking its machine"], READY: ["fork", "Forking its machine"], RUNNING: ["run", "Running the task"], CHECKPOINTING: ["checkpoint", "Capturing a checkpoint"] };
    const live = LIVE[b.status];
    if (live) out.push({ key: live[0], label: live[1], start: at, length: Math.max(0, now - new Date(submitted).getTime() - at), live: true });
  }
  return out;
}
