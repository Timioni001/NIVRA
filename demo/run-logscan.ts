/**
 * One task, four machines, four independent solutions, on whatever Virtax cluster your NIVRA is connected to.
 * The second demo workload: Logscan, a slow access-log analyser. It proves NIVRA generalises beyond Orderbook:
 * a different project, a different template, the same fork → branches → checkpoint flow, and the same four
 * rule-based demo engineer playbooks (the engineer detects which sample app it is in and applies that app's fix).
 * Needs NIVRA_API_KEY from Settings, API keys, and NIVRA_URL when NIVRA is not on localhost:3000.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Nivra, type BranchInput, type FileInput } from "@nivra/sdk";
import { loadEnv } from "../src/core/env.ts";

loadEnv();
const url = process.env.NIVRA_URL ?? "http://localhost:3000";
const apiKey = process.env.NIVRA_API_KEY;
if (!apiKey) { console.error(`Set NIVRA_API_KEY first. Make a key at ${url}/app/settings/keys`); process.exit(2); }
const nivra = new Nivra({ url, apiKey });
const image = process.env.NIVRA_DEMO_IMAGE ?? "docker.io/library/python:3.13-slim-bookworm";
const app = path.join(path.dirname(fileURLToPath(import.meta.url)), "app-logscan");
const s = (ms?: number) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)} s`);

async function files(): Promise<FileInput[]> {
  const names = (await readdir(app, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && !e.name.endsWith(".pyc") && !e.name.endsWith(".db") && e.name !== "access.log");
  return Promise.all(names.map(async (e) => { const from = path.join(e.parentPath, e.name); return { path: path.posix.join("/workspace", path.relative(app, from)), content: await readFile(from, "utf8") }; }));
}

const { data: projects } = await nivra.projects.list();
const project = projects.find((p) => p.name === "Logscan" && !p.archived_at) ?? (await nivra.projects.create({ name: "Logscan", description: "A slow access-log analyser, and four ways to fix it" }));

let { data: templates } = await nivra.templates.list({ project_id: project.id });
let template = templates.find((t) => t.name === "logscan" && t.ready_version);
if (!template) {
  console.log(`Preparing a machine from ${image}: boot, copy the sample app in, seed its log file, run its tests`);
  const t = await nivra.templates.create({ project_id: project.id, name: "logscan", description: "Python 3.13 with the sample app, a seeded access log and passing tests", image, cpus: 1, memory_mb: 384, setup: ["python3 seed.py", "python3 -m unittest"], files: await files() });
  for (;;) {
    const v = (await nivra.templates.get(t.id)).versions[0]!;
    if (v.status === "READY") { console.log(`Ready. Boot ${s(v.build_timings?.machine_ms)}, setup ${s(v.build_timings?.setup_ms)}, capture ${s(v.timings?.capture_ms)}`); break; }
    if (v.status === "FAILED") throw new Error(v.error ?? "The template could not be built");
    await new Promise((r) => setTimeout(r, 1000));
  }
  ({ data: templates } = await nivra.templates.list({ project_id: project.id }));
  template = templates.find((x) => x.name === "logscan")!;
}

const task = "The nightly log job is slow. Make it cheaper to run without changing what it returns.";
const branches: BranchInput[] = [
  { name: "Better algorithm", task, agent: { kind: "demo", playbook: "algorithm" }, checkpoint: "success", max_attempts: 2 },
  { name: "Less memory", task, agent: { kind: "demo", playbook: "memory" }, checkpoint: "success", max_attempts: 2 },
  { name: "Fewer reads", task, agent: { kind: "demo", playbook: "database" }, checkpoint: "success", max_attempts: 2 },
  { name: "Profile first", task, agent: { kind: "demo", playbook: "profile" }, checkpoint: "success", max_attempts: 2 },
];
const submitted = await nivra.executions.submit({ project_id: project.id, name: "Speed up the nightly log job", source: { template_id: template.id }, branches });
console.log(`\nOne task, four machines: ${url}/app/executions/${submitted.id}\n`);
const e = await nivra.executions.wait(submitted.id, { onChange: (now) => console.log(now.branches.map((b) => `${b.label} ${(b.outcome ?? b.status).toLowerCase()}`).join("   ")) });

console.log();
for (const b of e.branches) {
  console.log(`${b.label}  ${b.name}: ${b.outcome?.toLowerCase()}, fork ${s(b.timings.fork_ms)}, run ${s(b.timings.run_ms)}${b.result?.tests ? `, ${b.result.tests.passed} of ${b.result.tests.total} tests pass` : ""}`);
  console.log(`   ${b.result?.summary ?? b.error ?? ""}`);
}

const kept = e.branches.find((b) => b.checkpoint_id);
if (kept) {
  console.log(`\nRestoring branch ${kept.label} from the checkpoint it left`);
  const env = await nivra.environments.create({ project_id: project.id, name: `Restored ${kept.name}`.slice(0, 60), checkpoint_id: kept.checkpoint_id!, ttl_minutes: 60 });
  for (;;) {
    const now = await nivra.environments.get(env.id);
    if (now.status === "FAILED") throw new Error(now.error ?? "The checkpoint could not be restored");
    if (now.status === "READY") break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const tests = await nivra.environments.exec(env.id, "python3 -m unittest 2>&1 | tail -3", 120);
  console.log(`${tests.stdout.trim()}\n${url}/app/environments/${env.id}`);
}
if (e.branches.some((b) => b.outcome !== "COMPLETED")) process.exitCode = 1;
