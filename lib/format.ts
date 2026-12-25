/** A measured duration. Nothing is shown for one that was not measured. */
export function ms(v: number | null | undefined): string {
  if (v === null || v === undefined) return "Not measured";
  if (v < 1000) return `${Math.round(v)} ms`;
  if (v < 60_000) return `${(v / 1000).toFixed(v < 10_000 ? 2 : 1)} s`;
  const s = Math.round(v / 1000);
  return s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}
export const seconds = (v: number | null | undefined): string => (v === null || v === undefined ? "Not measured" : ms(v * 1000));

export function bytes(v: number | null | undefined): string {
  if (v === null || v === undefined) return "Not measured";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i && v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}
export const memory = (mb: number): string => bytes(mb * 1024 * 1024);
export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const number = (v: number): string => v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 2 : 1 });

export function ago(at: string | Date | null | undefined, now = Date.now()): string {
  if (!at) return "Never";
  const s = Math.round((now - new Date(at).getTime()) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return count(Math.floor(s / 86_400), "day") + " ago";
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export const exact = (at: string | Date): string => new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium" });

const KEYS: Record<string, string> = {
  queued_ms: "Waiting for room", network_ms: "Make its network", disk_ms: "Copy the disk", machine_ms: "Start the machine", identity_ms: "New identity", fork_ms: "Fork, start to ready", setup_ms: "Setup commands",
  deliver_ms: "Send the task", run_ms: "Run the task", artifacts_ms: "Collect the results", checkpoint_ms: "Capture a checkpoint", capture_ms: "Capture the point", cleanup_ms: "Remove the machine",
};
export const timingName = (key: string): string => KEYS[key] ?? key.replace(/_ms$/, "").replaceAll("_", " ");
