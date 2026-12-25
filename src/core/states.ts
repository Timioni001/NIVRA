/** Execution and branch lifecycle. The database refuses unknown states; this file refuses unknown moves. */
export const EXEC_STATES = ["CREATED", "QUEUED", "PROVISIONING", "READY", "RUNNING", "CHECKPOINTING", "COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT", "CLEANING", "CLEANED"] as const;
export type ExecState = (typeof EXEC_STATES)[number];
export type Outcome = "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT";

const ENDS: ExecState[] = ["FAILED", "CANCELLED", "TIMED_OUT"];
const NEXT: Record<ExecState, readonly ExecState[]> = {
  CREATED: ["QUEUED", "CANCELLED", "FAILED"],
  QUEUED: ["PROVISIONING", ...ENDS],
  PROVISIONING: ["READY", "QUEUED", ...ENDS],
  READY: ["RUNNING", "QUEUED", ...ENDS],
  RUNNING: ["CHECKPOINTING", "COMPLETED", "QUEUED", ...ENDS],
  CHECKPOINTING: ["COMPLETED", ...ENDS],
  COMPLETED: ["CLEANING"],
  FAILED: ["CLEANING"],
  CANCELLED: ["CLEANING"],
  TIMED_OUT: ["CLEANING"],
  CLEANING: ["CLEANED"],
  CLEANED: [],
};

export const canMove = (from: ExecState, to: ExecState): boolean => NEXT[from].includes(to);

/** Every state `to` can be reached from. Used as the guard in the UPDATE itself, so two workers cannot both win. */
export const sourcesOf = (to: ExecState): ExecState[] => EXEC_STATES.filter((from) => canMove(from, to));

export const isOutcome = (s: string): s is Outcome => s === "COMPLETED" || s === "FAILED" || s === "CANCELLED" || s === "TIMED_OUT";
export const isFinished = (s: ExecState): boolean => isOutcome(s) || s === "CLEANING" || s === "CLEANED";

interface BranchView { status: ExecState; outcome: Outcome | null }

/** What the whole execution says, from what its branches say. */
export function rollup(branches: readonly BranchView[]): ExecState {
  if (branches.length === 0) return "QUEUED";
  const open = branches.filter((b) => !b.outcome);
  if (open.length > 0) {
    for (const s of ["RUNNING", "CHECKPOINTING", "READY", "PROVISIONING"] as const) if (open.some((b) => b.status === s)) return s;
    // Some branches ended while others still wait for room: the execution is under way.
    return open.length < branches.length ? "RUNNING" : "QUEUED";
  }
  for (const s of ["FAILED", "TIMED_OUT", "CANCELLED"] as const) if (branches.some((b) => b.outcome === s)) return s;
  return "COMPLETED";
}
