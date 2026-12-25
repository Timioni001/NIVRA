import type { AgentSpec } from "../api/schemas.ts";
import type { ExecResult } from "../virtax/adapter.ts";

export interface AgentTask { task: string; workdir: string; runDir: string; orgId: string }

/** An agent that is a program inside the machine: files to deliver and one command to run. */
export interface GuestPlan { where: "guest"; files: { path: string; content: string; mode?: number }[]; command: string }

export interface HostTools {
  /** Runs a shell command in the branch's machine, in its workspace. */
  shell(command: string, timeoutS: number): Promise<ExecResult>;
  log(stream: "stdout" | "stderr" | "system", text: string): Promise<void>;
  /** Saved after every step, so a restarted worker goes on from there. */
  load<T>(): T | undefined;
  save(state: unknown): Promise<void>;
  signal: AbortSignal;
}

/** An agent whose loop runs beside the control plane and only reaches into the machine to run commands. Its model key never enters the machine. */
export interface HostPlan { where: "host"; run(tools: HostTools): Promise<{ exitCode: number }> }

/** What it takes to add an agent: turn its settings and a task into one of the two plans. */
export interface AgentAdapter<Kind extends AgentSpec["kind"] = AgentSpec["kind"]> {
  readonly kind: Kind;
  plan(spec: Extract<AgentSpec, { kind: Kind }>, task: AgentTask): Promise<GuestPlan | HostPlan>;
}
