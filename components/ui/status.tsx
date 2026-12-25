import { Ban, Camera, CircleCheck, CircleDashed, CircleX, Eraser, LoaderCircle, Play, Power, TimerOff, type LucideIcon } from "lucide-react";

type Look = [label: string, kind: "idle" | "busy" | "live" | "ok" | "warn" | "err", icon: LucideIcon];
const LOOK: Record<string, Look> = {
  CREATED: ["Created", "idle", CircleDashed], QUEUED: ["Queued", "idle", CircleDashed], PROVISIONING: ["Forking", "busy", LoaderCircle], READY: ["Ready", "ok", CircleCheck], RUNNING: ["Running", "live", Play],
  CHECKPOINTING: ["Capturing", "busy", Camera], COMPLETED: ["Completed", "ok", CircleCheck], FAILED: ["Failed", "err", CircleX], CANCELLED: ["Cancelled", "idle", Ban], TIMED_OUT: ["Timed out", "warn", TimerOff],
  CLEANING: ["Cleaning up", "busy", Eraser], CLEANED: ["Cleaned up", "idle", CircleCheck], STOPPING: ["Stopping", "busy", LoaderCircle], STOPPED: ["Stopped", "idle", Power], STARTING: ["Starting", "busy", LoaderCircle],
  CAPTURING: ["Capturing", "busy", Camera], BUILDING: ["Building", "busy", LoaderCircle], DELETING: ["Removing", "busy", Eraser], DELETED: ["Removed", "idle", Ban],
  connected: ["Connected", "ok", CircleCheck], disconnected: ["Not connected", "err", CircleX], unknown: ["Checking", "idle", CircleDashed],
};
const MOVING = new Set<LucideIcon>([LoaderCircle]);

/** An environment's PROVISIONING is a boot, a branch's is a fork, so the label can be given. */
export function Status({ value, label, className = "" }: { value: string; label?: string; className?: string }) {
  const [text, kind, Icon] = LOOK[value] ?? [value, "idle", CircleDashed];
  return (
    <span className={`state state-${kind} ${className}`}>
      <Icon className={`size-3.5 ${MOVING.has(Icon) ? "animate-spin" : ""}`} aria-hidden strokeWidth={2.2} />
      {label ?? text}
    </span>
  );
}

/** What a branch or execution amounts to: its outcome once it has one, its state until then. */
export const shown = (x: { status: string; outcome?: string | null }): string => x.outcome ?? x.status;
