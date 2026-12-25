import path from "node:path";
import { db } from "../db/index.ts";
import { sha256 } from "../core/crypto.ts";
import { newId } from "../core/ids.ts";
import { artifactStore } from "../storage/index.ts";
import type { VirtaxAdapter } from "../virtax/adapter.ts";

const MAX_FILE = 25 * 1024 * 1024;
const MAX_FILES = 200;

export interface BranchResult { summary?: string; tests?: { passed: number; failed: number; total: number }; metrics?: { name: string; before?: number; after: number; unit: string }[] }
export interface Measured { cpu_seconds?: number; wall_seconds?: number; peak_memory_mb?: number; disk_read_bytes?: number; disk_written_bytes?: number; net_received_bytes?: number; net_sent_bytes?: number }

const kindOf = (name: string): "patch" | "report" | "log" | "file" | "metadata" =>
  name.endsWith(".patch") || name.endsWith(".diff") ? "patch" : name === "result.json" ? "metadata" : name.startsWith("logs/") || name.endsWith(".log") ? "log" : /report|test|coverage|profile/i.test(name) ? "report" : "file";

export async function saveArtifact(b: { id: string; execution_id: string; project_id: string; attempt: number }, name: string, data: Uint8Array): Promise<void> {
  const [had] = await db()<{ id: string }[]>`select id from artifacts where branch_id = ${b.id} and attempt = ${b.attempt} and path = ${name}`;
  const id = had?.id ?? newId("art");
  const key = `${b.project_id}/${b.id}/${id}`;
  // Bytes first, then the row: a listed artifact can always be read.
  await artifactStore().put(key, data);
  await db()`insert into artifacts (id, project_id, execution_id, branch_id, attempt, path, kind, size, sha256, storage_key)
    values (${id}, ${b.project_id}, ${b.execution_id}, ${b.id}, ${b.attempt}, ${name}, ${kindOf(name)}, ${data.byteLength}, ${sha256(data)}, ${key})
    on conflict (branch_id, attempt, path) do update set size = excluded.size, sha256 = excluded.sha256, kind = excluded.kind`;
}

/** Copies what the branch left in its artifacts directory, and its full output, out of the machine. Answers with notes on what was left behind. */
export async function collect(virtax: VirtaxAdapter, machine: string, dir: string, b: { id: string; execution_id: string; project_id: string; attempt: number }): Promise<{ result: BranchResult | null; notes: string[]; count: number }> {
  const notes: string[] = [];
  let result: BranchResult | null = null;
  const listing = await virtax.exec(machine, ["/bin/sh", "-c", 'cd "$1/artifacts" && find . -type f | sort', "sh", dir], { timeoutS: 60 });
  const names = listing.stdout.split("\n").filter(Boolean).map((n) => path.posix.normalize(n));
  if (names.length > MAX_FILES) notes.push(`Only the first ${MAX_FILES} of ${names.length} artifacts were kept.`);
  let count = 0;
  const take = async (from: string, as: string) => {
    const data = await virtax.readFile(machine, from, { length: MAX_FILE + 1 });
    if (data.byteLength > MAX_FILE) return void notes.push(`${as} is over 25 MB and was not kept.`);
    if (!data.byteLength) return;
    await saveArtifact(b, as, data);
    count++;
    if (as === "result.json") result = readResult(data) ?? (notes.push("result.json does not have the expected shape, so its numbers are not shown."), null);
  };
  for (const name of names.slice(0, MAX_FILES)) if (!name.startsWith("..") && name.length <= 300) await take(`${dir}/artifacts/${name}`, name);
  await take(`${dir}/out`, "logs/stdout.log");
  await take(`${dir}/err`, "logs/stderr.log");
  const said = await virtax.exec(machine, ["/bin/sh", "-c", 'cat "$1/notes" 2>/dev/null || true', "sh", dir], { timeoutS: 30 });
  notes.push(...said.stdout.split("\n").filter(Boolean));
  return { result, notes, count };
}

/** result.json comes from the guest, so every field is checked and nothing else is kept. */
export function readResult(data: Uint8Array): BranchResult | undefined {
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder().decode(data)); } catch { return undefined; }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const out: BranchResult = {};
  if (typeof r.summary === "string") out.summary = r.summary.slice(0, 2000);
  const t = r.tests as Record<string, unknown> | undefined;
  if (t && num(t.passed) && num(t.failed)) out.tests = { passed: t.passed, failed: t.failed, total: num(t.total) ? t.total : t.passed + t.failed };
  if (Array.isArray(r.metrics)) {
    out.metrics = r.metrics.slice(0, 20).flatMap((m: Record<string, unknown>) => (m && typeof m.name === "string" && num(m.after) ? [{ name: m.name.slice(0, 80), ...(num(m.before) ? { before: m.before } : {}), after: m.after, unit: String(m.unit ?? "").slice(0, 20) }] : []));
  }
  return out;
}

/** What the guest's own kernel counted, and what Virtax counted for its devices. A number nobody took is left out. */
export async function measure(virtax: VirtaxAdapter, machine: string, dir: string): Promise<Measured> {
  const r = await virtax.exec(machine, ["/bin/sh", "-c", 'cd "$1"; for f in cpu0 cpu1 up0 up1 peak; do echo "$f $(cat $f 2>/dev/null)"; done; echo "hz $(getconf CLK_TCK 2>/dev/null)"', "sh", dir], { timeoutS: 30 });
  const v = Object.fromEntries(r.stdout.split("\n").map((l) => l.split(" ")).filter((p) => p.length === 2 && p[1]).map(([k, n]) => [k, Number(n)])) as Record<string, number | undefined>;
  const m: Measured = {};
  // Linux has reported these ticks at 100 per second to user space on x86 and arm64 for decades; getconf is asked first.
  if (v.cpu0 !== undefined && v.cpu1 !== undefined) m.cpu_seconds = (v.cpu1 - v.cpu0) / (v.hz ?? 100);
  if (v.up0 !== undefined && v.up1 !== undefined) m.wall_seconds = Math.round((v.up1 - v.up0) * 100) / 100;
  if (v.peak !== undefined) m.peak_memory_mb = Math.round((v.peak / 1024) * 10) / 10;
  const bytes = (await virtax.machine(machine))?.bytes;
  if (bytes) Object.assign(m, { disk_read_bytes: bytes.diskRead, disk_written_bytes: bytes.diskWritten, net_received_bytes: bytes.netReceived, net_sent_bytes: bytes.netSent });
  return m;
}
