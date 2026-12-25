import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentSpec } from "../api/schemas.ts";
import { modelAgent } from "./model.ts";
import type { AgentAdapter, AgentTask, GuestPlan, HostPlan } from "./types.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

/** A command the developer wrote. The task text, if any, is at $NIVRA_TASK_FILE. */
const command: AgentAdapter<"command"> = { kind: "command", plan: async (spec) => ({ where: "guest", files: [], command: spec.command }) };

/** Any agent program that is in the machine image. It reads its task from a file, as plain text or as JSON. */
const external: AgentAdapter<"external"> = {
  kind: "external",
  plan: async (spec, t) => ({
    where: "guest", command: spec.command,
    files: spec.task_format === "json" ? [{ path: `${t.runDir}/task.json`, content: JSON.stringify({ task: t.task, workdir: t.workdir, artifacts: `${t.runDir}/artifacts`, result: `${t.runDir}/artifacts/result.json` }, null, 2) }] : [],
  }),
};

/** The built-in demonstration engineer. It is a rule-based program with four playbooks, not a language model. */
const demo: AgentAdapter<"demo"> = {
  kind: "demo",
  plan: async (spec, t) => ({ where: "guest", files: [{ path: `${t.runDir}/agent/engineer.py`, content: await readFile(path.join(here, "demo", "engineer.py"), "utf8") }], command: `exec python3 -u "${t.runDir}/agent/engineer.py" ${spec.playbook}` }),
};

const ADAPTERS = { command, external, demo, model: modelAgent } as { [K in AgentSpec["kind"]]: AgentAdapter<K> };

export function planAgent(spec: AgentSpec, task: AgentTask): Promise<GuestPlan | HostPlan> {
  return (ADAPTERS[spec.kind] as AgentAdapter).plan(spec, task);
}
