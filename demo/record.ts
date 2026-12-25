/** Saves one finished execution of the demo as lib/recorded-run.json, which the landing page shows. Usage: tsx demo/record.ts EXECUTION_ID "where it ran" */
import { writeFile } from "node:fs/promises";
import { Nivra } from "@nivra/sdk";

const [id, where] = process.argv.slice(2);
if (!id || !where || !process.env.NIVRA_API_KEY) { console.error('Usage: NIVRA_API_KEY=… tsx demo/record.ts EXECUTION_ID "where it ran"'); process.exit(2); }
const nivra = new Nivra({ url: process.env.NIVRA_URL ?? "http://localhost:3000", apiKey: process.env.NIVRA_API_KEY });
const e = await nivra.executions.get(id);
if (!e.checkpoint_id || e.source_kind !== "template" || !e.branches.every((b) => b.outcome === "COMPLETED" && b.result?.tests && b.result.metrics)) throw new Error("Give an execution from a template in which every branch completed and reported metrics.");
const v = (await nivra.templates.get(e.source_id)).versions.find((x) => x.id === e.template_version_id)!;
/** What each approach set out to change. */
const FOCUS: Record<string, string> = { algorithm: "Recommendation time", memory: "Export peak memory", database: "Report queries", profile: "Report time" };
await writeFile("lib/recorded-run.json", `${JSON.stringify({
  date: e.created_at, where, name: e.name, source: e.source_label,
  prepare: { machine_ms: v.build_timings!.machine_ms, setup_ms: v.build_timings!.setup_ms, capture_ms: v.timings!.capture_ms },
  branches: e.branches.map((b) => ({ label: b.label, name: b.name, outcome: b.outcome, fork_ms: b.timings.fork_ms, run_ms: b.timings.run_ms, summary: b.result!.summary, tests: { passed: b.result!.tests!.passed, total: b.result!.tests!.total }, focus: b.result!.metrics!.find((m) => m.name === FOCUS[b.agent.kind === "demo" ? b.agent.playbook : ""]) ?? b.result!.metrics![0] })),
}, null, 2)}\n`);
