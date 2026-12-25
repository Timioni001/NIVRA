import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { planAgent } from "../agents/index.ts";
import type { AgentSpec } from "../api/schemas.ts";
import { event } from "../control/access.ts";
import { enqueue } from "../control/jobs.ts";
import { egressOf } from "../control/projects.ts";
import { release, reserve } from "../control/quotas.ts";
import type { CheckpointRow } from "../control/workloads.ts";
import { unseal } from "../core/crypto.ts";
import { newId } from "../core/ids.ts";
import { log } from "../core/log.ts";
import { isFinished, rollup, sourcesOf, type ExecState, type Outcome } from "../core/states.ts";
import { db, json, type Tx } from "../db/index.ts";
import type { VirtaxAdapter } from "../virtax/adapter.ts";
import { InfraError } from "../virtax/errors.ts";
import { collect, measure, saveArtifact, type BranchResult, type Measured } from "./collect.ts";
import { Permanent, opKey, record, sleep, sweep, timed, type Ctx, type Handler, type Step } from "./context.ts";
import { commitOf } from "./environments.ts";
import { LogWriter } from "./logs.ts";
import { bringUp, giveIdentity } from "./machine.ts";

const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "guest", "runner.sh");

interface Branch {
  id: string; execution_id: string; project_id: string; label: string; name: string; task: string; agent: AgentSpec; status: ExecState; outcome: Outcome | null;
  cpus: number; memory_mb: number; timeout_s: number; max_attempts: number; attempt: number; checkpoint_mode: "never" | "success" | "always"; network_policy_id: string | null;
  machine_ref: string | null; agent_state: unknown; offsets: { out: number; err: number }; cancel_requested: boolean; timings: Record<string, number>; created_at: Date; started_at: Date | null; deadline_at: Date | null; measured: Measured | null; error: string | null;
}
interface Execution { id: string; name: string; checkpoint_id: string | null; config: { env: Record<string, string>; secrets: string[]; workdir: string; collect_patch: boolean; artifact_paths: string[] }; template_version_id: string | null }

const branchOf = async (id: string) => (await db()<Branch[]>`select * from execution_branches where id = ${id}`)[0];

/** Moves a branch, if the move is allowed from where it is now, and brings its execution's status along in the same transaction. */
async function move(orgId: string, b: Branch, to: ExecState, set: Record<string, unknown> = {}, message?: string, data?: Record<string, unknown>): Promise<boolean> {
  return db().begin(async (tx) => {
    await tx`select 1 from executions where id = ${b.execution_id} for update`;
    const done = await tx`update execution_branches set ${tx({ status: to, ...set })} where id = ${b.id} and status = any(${sourcesOf(to)}) returning id`;
    if (!done.length) return false;
    await followBranches(tx, orgId, b);
    await event(tx, { orgId, projectId: b.project_id, entity: "branch", id: b.id, type: to.toLowerCase(), message: message ?? `Branch ${b.label} is ${to.toLowerCase()}`, data: { execution_id: b.execution_id, ...data } });
    return true;
  });
}

async function followBranches(tx: Tx, orgId: string, b: Branch): Promise<void> {
  const all = await tx<{ status: ExecState; outcome: Outcome | null }[]>`select status, outcome from execution_branches where execution_id = ${b.execution_id}`;
  const next = rollup(all);
  const over = isFinished(next);
  const [was] = await tx<{ status: ExecState }[]>`select status from executions where id = ${b.execution_id}`;
  if (was!.status === next) return;
  await tx`update executions set status = ${next}, started_at = coalesce(started_at, ${next === "QUEUED" ? null : new Date()}), finished_at = ${over ? new Date() : null} where id = ${b.execution_id}`;
  if (over) {
    const count = (o: Outcome) => all.filter((x) => x.outcome === o).length;
    await event(tx, { orgId, projectId: b.project_id, entity: "execution", id: b.execution_id, type: next.toLowerCase(), message: `Execution finished: ${count("COMPLETED")} of ${all.length} branches completed` });
  }
}

const VERB: Record<Outcome, string> = { COMPLETED: "completed", FAILED: "failed", CANCELLED: "was cancelled", TIMED_OUT: "ran out of time" };

async function finish(orgId: string, b: Branch, outcome: Outcome, more: { exit_code?: number | null; error?: string | null; result?: BranchResult | null; measured?: Measured | null; timings?: Record<string, number> } = {}): Promise<void> {
  await move(orgId, b, outcome, {
    outcome, finished_at: new Date(), agent_state: null, exit_code: more.exit_code ?? null, error: more.error ?? null,
    result: more.result ? json(more.result) : null, measured: more.measured ? json(more.measured) : null, timings: json(more.timings ?? b.timings),
  }, `Branch ${b.label} ${VERB[outcome]}${more.error ? `: ${more.error}` : ""}`);
  await enqueue(db(), { orgId, type: "branch.clean", subject: b.id, maxAttempts: 50 });
}

/** Another try starts from the checkpoint on a new machine, never from whatever the last one left behind. */
async function tryAgain(ctx: Ctx, b: Branch, why: string): Promise<Step> {
  await sweep(await ctx.virtax(), ctx.orgId, { type: "branch", id: b.id });
  await release(db(), "branch", b.id, b.measured);
  await move(ctx.orgId, b, "QUEUED", { attempt: b.attempt + 1, machine_ref: null, machine: null, agent_state: null, offsets: json({ out: 0, err: 0 }), started_at: null, deadline_at: null, timings: json({}) }, `Branch ${b.label} starts attempt ${b.attempt + 1} of ${b.max_attempts}: ${why}`);
  return { again: 0 };
}

async function run(ctx: Ctx): Promise<Step> {
  let b = await branchOf(ctx.job.subject_id);
  if (!b) return;
  if (b.outcome) return void (await enqueue(db(), { orgId: ctx.orgId, type: "branch.clean", subject: b.id, maxAttempts: 50 }));
  const [e] = await db()<Execution[]>`select * from executions where id = ${b.execution_id}`;
  if (b.cancel_requested && (b.status === "QUEUED" || b.status === "PROVISIONING" || b.status === "READY")) return finish(ctx.orgId, b, "CANCELLED");

  const timings = { ...b.timings };
  if (b.status === "QUEUED" || b.status === "PROVISIONING") {
    const [c] = e!.checkpoint_id ? await db()<CheckpointRow[]>`select * from checkpoints where id = ${e!.checkpoint_id}` : [];
    if (c?.status === "CAPTURING") return { again: 300 };
    if (c?.status !== "READY" || !c.point_ref || !c.boot_disk_ref) throw new Permanent(`The checkpoint this execution starts from is not usable${c?.error ? `: ${c.error}` : "."}`);
    if (b.status === "QUEUED") {
      const room = await db().begin((tx) => reserve(tx, { usageId: newId("usg"), orgId: ctx.orgId, projectId: b!.project_id, ownerType: "branch", ownerId: b!.id, cpus: b!.cpus, memoryMb: b!.memory_mb }));
      if (!room) return { again: 1500 };
      timings.queued_ms = Date.now() - b.created_at.getTime();
      if (!(await move(ctx.orgId, b, "PROVISIONING", { timings: json(timings) }, `Branch ${b.label} is forking its machine from ${c.name}`))) return { again: 0 };
    }
    const virtax = await ctx.virtax();
    const start = performance.now();
    const m = await bringUp(virtax, { orgId: ctx.orgId, projectId: b.project_id, owner: { type: "branch", id: b.id }, attempt: b.attempt, name: `${e!.name} ${b.label}`, egress: await egressOf(b.network_policy_id), from: { point: c.point_ref, bootDisk: c.boot_disk_ref } }, timings);
    ctx.signal.throwIfAborted();
    await timed(timings, "identity_ms", () => giveIdentity(virtax, m.ref, `${b!.label.toLowerCase()}-${b!.id.slice(-8)}`));
    timings.fork_ms = Math.round(performance.now() - start);
    if (!(await move(ctx.orgId, b, "READY", { machine_ref: m.ref, machine: json(m), timings: json(timings) }, `Branch ${b.label} has its own machine after ${(timings.fork_ms / 1000).toFixed(1)} s`, timings))) return { again: 0 };
    b = (await branchOf(b.id))!;
    if (b.cancel_requested) return finish(ctx.orgId, b, "CANCELLED");
  }
  return execute(ctx, b, e!, timings);
}

async function environmentFor(b: Branch, e: Execution, dir: string): Promise<Record<string, string>> {
  const env: Record<string, string> = { ...e.config.env };
  if (e.config.secrets.length) {
    const rows = await db()<{ name: string; value_enc: string }[]>`select name, value_enc from project_secrets where project_id = ${b.project_id} and name = any(${e.config.secrets})`;
    for (const name of e.config.secrets) {
      const row = rows.find((r) => r.name === name);
      if (!row) throw new Permanent(`The project secret ${name} was removed before this branch could use it.`);
      env[name] = unseal(row.value_enc, `secret:${b.project_id}:${name}`);
    }
  }
  return {
    ...env, NIVRA_BRANCH: b.label, NIVRA_BRANCH_ID: b.id, NIVRA_EXECUTION_ID: b.execution_id, NIVRA_WORKDIR: e.config.workdir, NIVRA_TIMEOUT: String(b.timeout_s), NIVRA_COLLECT_PATCH: e.config.collect_patch ? "1" : "0",
    NIVRA_ARTIFACT_PATHS: e.config.artifact_paths.join("\n"), NIVRA_ARTIFACTS: `${dir}/artifacts`, NIVRA_RESULT: `${dir}/artifacts/result.json`,
    NIVRA_TASK_FILE: `${dir}/${b.agent.kind === "external" && b.agent.task_format === "json" ? "task.json" : "task.txt"}`,
  };
}

async function execute(ctx: Ctx, first: Branch, e: Execution, timings: Record<string, number>): Promise<Step> {
  let b = first;
  const virtax = await ctx.virtax();
  const machine = b.machine_ref!;
  const dir = `/nivra/run/${b.id}-${b.attempt}`;
  const env = await environmentFor(b, e, dir);
  const plan = await planAgent(b.agent, { task: b.task, workdir: e.config.workdir, runDir: dir, orgId: ctx.orgId });

  if (b.status === "READY") {
    await timed(timings, "deliver_ms", async () => {
      const made = await virtax.exec(machine, ["/bin/sh", "-c", 'mkdir -p "$1/artifacts" "$1/agent"', "sh", dir], { timeoutS: 60 });
      if (made.code !== 0) throw new Permanent(`The machine could not take the task: ${made.stderr.slice(0, 300)}`);
      await virtax.writeFile(machine, `${dir}/runner.sh`, await readFile(RUNNER, "utf8"), 0o755);
      await virtax.writeFile(machine, `${dir}/task.txt`, b.task);
      if (plan.where === "guest") {
        for (const f of plan.files) await virtax.writeFile(machine, f.path, f.content, f.mode);
        await virtax.writeFile(machine, `${dir}/command.sh`, `${plan.command}\n`);
      }
    });
    const now = new Date();
    await move(ctx.orgId, b, "RUNNING", { started_at: now, deadline_at: new Date(now.getTime() + b.timeout_s * 1000), timings: json(timings) }, `Branch ${b.label} is running: ${b.name}`);
    b = (await branchOf(b.id))!;
  }

  if (b.status === "RUNNING") {
    const logs = await LogWriter.open(b.id, b.attempt, b.offsets);
    const end = plan.where === "guest" ? await followGuest(ctx, virtax, b, dir, env, logs) : await runHost(ctx, virtax, b, dir, env, logs, plan, e.config.workdir);
    timings.run_ms = Date.now() - b.started_at!.getTime();

    const saved = await timed(timings, "artifacts_ms", async () => {
      const got = await collect(virtax, machine, dir, b);
      return { ...got, measured: await measure(virtax, machine, dir), commit: await commitOf(virtax, machine, e.config.workdir) };
    });
    for (const note of saved.notes) logs.text("system", note);
    await logs.flush();
    await saveArtifact(b, "nivra.json", Buffer.from(JSON.stringify({
      execution_id: b.execution_id, branch_id: b.id, attempt: b.attempt, machine, checkpoint_id: e.checkpoint_id, template_version_id: e.template_version_id, workdir: e.config.workdir, git_commit: saved.commit,
      agent: b.agent, exit_code: end.exitCode, outcome: end.outcome, started_at: b.started_at, timings, measured: saved.measured,
    }, null, 2)));
    const outcome = { exit_code: end.exitCode, error: end.error ?? null, result: saved.result, measured: saved.measured, timings };

    if (end.outcome === "FAILED" && b.attempt < b.max_attempts) return tryAgain(ctx, { ...b, measured: saved.measured }, end.error ?? `the command exited with ${end.exitCode}`);
    const wants = b.checkpoint_mode === "always" ? end.outcome !== "CANCELLED" : b.checkpoint_mode === "success" && end.outcome === "COMPLETED";
    if (!wants) return finish(ctx.orgId, b, end.outcome, outcome);
    await move(ctx.orgId, b, "CHECKPOINTING", { exit_code: end.exitCode, error: end.error ?? null, result: saved.result ? json(saved.result) : null, measured: json(saved.measured), timings: json(timings), agent_state: json({ outcome: end.outcome, commit: saved.commit }) });
    b = (await branchOf(b.id))!;
  }

  if (b.status !== "CHECKPOINTING") return;
  const kept = b as Branch & { exit_code: number | null; result: BranchResult | null };
  const { outcome, commit } = b.agent_state as { outcome: Outcome; commit: string | null };
  let error = b.error;
  try {
    await captureBranch(ctx, virtax, b, e, timings, commit);
  } catch (failure) {
    if (failure instanceof InfraError && failure.transient && ctx.job.attempts < ctx.job.max_attempts) throw failure;
    // The work itself is done and collected. Losing the checkpoint is reported, not turned into a failed branch.
    error = [error, `The branch checkpoint was not kept: ${(failure as Error).message}`].filter(Boolean).join(" ");
  }
  return finish(ctx.orgId, b, outcome, { exit_code: kept.exit_code, error, result: kept.result, measured: b.measured, timings });
}

async function captureBranch(ctx: Ctx, virtax: VirtaxAdapter, b: Branch, e: Execution, timings: Record<string, number>, commit: string | null): Promise<void> {
  let [c] = await db()<{ id: string }[]>`select id from checkpoints where branch_id = ${b.id} and status = 'CAPTURING'`;
  if (!c) {
    const [parent] = await db()<{ metadata: Record<string, unknown> }[]>`select metadata from checkpoints where id = ${e.checkpoint_id}`;
    c = { id: newId("cpt") };
    await db()`insert into checkpoints (id, project_id, name, origin, parent_id, branch_id, template_version_id, machine_ref, cpus, memory_mb, metadata)
      values (${c.id}, ${b.project_id}, ${`${e.name} ${b.label}`.slice(0, 60)}, 'branch', ${e.checkpoint_id}, ${b.id}, ${e.template_version_id}, ${b.machine_ref}, ${b.cpus}, ${b.memory_mb},
        ${json({ ...parent?.metadata, workdir: e.config.workdir, env: e.config.env, git_commit: commit, execution_id: b.execution_id, agent: b.agent, attempt: b.attempt })})`;
  }
  try {
    const key = opKey(c.id, 1, "point");
    const point = await timed(timings, "checkpoint_ms", async () => {
      const ref = await virtax.ensurePoint({ opKey: key, orgId: ctx.orgId, name: `${e.name} ${b.label}` }, b.machine_ref!);
      await record(ctx.orgId, b.project_id, { type: "checkpoint", id: c.id }, "point", ref, key);
      return virtax.waitPoint(ref, 10 * 60_000);
    });
    await db()`update checkpoints set status = 'READY', ready_at = now(), point_ref = ${point.ref}, boot_disk_ref = ${point.bootDisk ?? null}, timings = ${json({ capture_ms: timings.checkpoint_ms })} where id = ${c.id}`;
    await event(db(), { orgId: ctx.orgId, projectId: b.project_id, entity: "checkpoint", id: c.id, type: "ready", message: `Captured branch ${b.label} of ${e.name}`, data: { execution_id: b.execution_id, branch_id: b.id } });
  } catch (error) {
    if (!(error instanceof InfraError && error.transient)) await db()`update checkpoints set status = 'FAILED', error = ${(error as Error).message} where id = ${c.id}`;
    throw error;
  }
}

interface End { outcome: Outcome; exitCode: number | null; error?: string }

/** Follows a detached job in the guest. The job does not depend on this connection: after any cut it is found again and read from the stored offset. */
async function followGuest(ctx: Ctx, virtax: VirtaxAdapter, b: Branch, dir: string, env: Record<string, string>, logs: LogWriter): Promise<End> {
  const machine = b.machine_ref!;
  const deadline = b.deadline_at!.getTime();
  let cancelled = false;
  let cancelAt = 0;
  let stopped = false;
  let current: Awaited<ReturnType<VirtaxAdapter["spawn"]>> | undefined;

  const watch = (async () => {
    while (!stopped && !ctx.signal.aborted) {
      await sleep(700, ctx.signal);
      await logs.flush();
      if (stopped) break;
      if (!cancelled) {
        const [now] = await db()<{ cancel_requested: boolean }[]>`select cancel_requested from execution_branches where id = ${b.id}`;
        if (now?.cancel_requested) {
          cancelled = true;
          cancelAt = Date.now();
          await virtax.exec(machine, ["/bin/sh", `${dir}/runner.sh`, "cancel", dir], { timeoutS: 30 });
        }
      }
      // The guest enforces the limit itself. This is for a guest that no longer does.
      if (Date.now() > deadline + 60_000 || (cancelled && Date.now() > cancelAt + 60_000)) { stopped = true; await current?.close(); }
    }
    if (ctx.signal.aborted) await current?.close();
  })();
  // A watcher error is raised below, once the stream has been let go.
  let watchError: unknown;
  watch.catch((error) => { watchError = error; void current?.close(); });

  try {
    for (let cuts = 0; ; ) {
      const exit = await exitCode(virtax, machine, dir);
      if (exit !== undefined) {
        await drain(virtax, machine, dir, logs);
        if (cancelled) return { outcome: "CANCELLED", exitCode: exit };
        if ((exit === 124 || exit === 137) && Date.now() >= deadline - 1500) return { outcome: "TIMED_OUT", exitCode: exit, error: `Stopped at the time limit of ${b.timeout_s} s` };
        return exit === 0 ? { outcome: "COMPLETED", exitCode: 0 } : { outcome: "FAILED", exitCode: exit, error: `The command exited with ${exit}` };
      }
      if (stopped) return cancelled ? { outcome: "CANCELLED", exitCode: null } : { outcome: "TIMED_OUT", exitCode: null, error: "The machine did not stop at its time limit" };
      ctx.signal.throwIfAborted();
      if (watchError) throw watchError;
      const from = logs.position();
      logs.rewind();
      const began = Date.now();
      try {
        current = await virtax.spawn(machine, ["/bin/sh", `${dir}/runner.sh`, "attach", dir, String(from.out), String(from.err)], { env });
        const read = async (which: "out" | "err", s: AsyncIterable<Uint8Array>) => { for await (const chunk of s) logs.bytes(which, chunk); };
        await Promise.all([read("out", current.stdout), read("err", current.stderr), current.exit]);
      } catch (error) {
        log.debug("log stream was cut", { branch: b.id, error });
      }
      await current?.close().catch(() => {});
      // A stream that ends at once, again and again, with no exit code means the machine is not what we think it is.
      cuts = Date.now() - began < 2000 ? cuts + 1 : 0;
      if (cuts > 2) {
        const m = await virtax.machine(machine);
        if (m?.phase !== "running") throw new Permanent(`The branch's machine is ${m ? m.phase : "gone"}.`);
      }
      if (cuts > 8) throw new InfraError("unavailable", "stream", "The branch's output could not be read");
      if (cuts) await sleep(250 * cuts, ctx.signal);
    }
  } finally {
    stopped = true;
    await current?.close().catch(() => {});
    await watch.catch(() => {});
    if (!ctx.signal.aborted) await logs.flush();
  }
}

async function exitCode(virtax: VirtaxAdapter, machine: string, dir: string): Promise<number | undefined> {
  const r = await virtax.exec(machine, ["/bin/sh", "-c", 'if [ -f "$1/exit" ]; then cat "$1/exit"; elif [ -f "$1/lost" ]; then echo lost; fi', "sh", dir], { timeoutS: 30 });
  if (r.stdout.trim() === "lost") throw new Permanent("The machine restarted while the task was running, so the task was lost.");
  return r.stdout.trim() ? Number(r.stdout.trim()) : undefined;
}

/** Reads what the stream had not delivered when the job ended. */
async function drain(virtax: VirtaxAdapter, machine: string, dir: string, logs: LogWriter): Promise<void> {
  logs.rewind();
  for (const which of ["out", "err"] as const) {
    for (let at = logs.position()[which]; ; ) {
      const chunk = await virtax.readFile(machine, `${dir}/${which}`, { offset: at, length: 1 << 20 });
      at += chunk.byteLength;
      logs.bytes(which, chunk, chunk.byteLength < 1 << 20);
      await logs.flush();
      if (chunk.byteLength < 1 << 20) break;
    }
  }
}

async function runHost(ctx: Ctx, virtax: VirtaxAdapter, b: Branch, dir: string, env: Record<string, string>, logs: LogWriter, plan: Extract<Awaited<ReturnType<typeof planAgent>>, { where: "host" }>, workdir: string): Promise<End> {
  const machine = b.machine_ref!;
  const script = (args: string[]) => virtax.exec(machine, ["/bin/sh", `${dir}/runner.sh`, ...args], { env, timeoutS: 300 });
  const over = await exitCode(virtax, machine, dir);
  if (over !== undefined) return over === 0 ? { outcome: "COMPLETED", exitCode: 0 } : { outcome: "FAILED", exitCode: over };
  const began = await virtax.exec(machine, ["/bin/sh", "-c", '[ -f "$1/up0" ]', "sh", dir], { timeoutS: 30 });
  if (began.code !== 0) await script(["prep", dir]);

  const late = AbortSignal.timeout(Math.max(1, b.deadline_at!.getTime() - Date.now()));
  const cancel = new AbortController();
  const signal = AbortSignal.any([ctx.signal, late, cancel.signal]);
  let running = true;
  const watch = (async () => {
    while (running && !signal.aborted) {
      await sleep(1000, signal);
      const [now] = await db()<{ cancel_requested: boolean }[]>`select cancel_requested from execution_branches where id = ${b.id}`;
      if (now?.cancel_requested) cancel.abort();
    }
  })().catch((error) => log.warn("cancel watch stopped", { branch: b.id, error }));
  const stop = new Promise<never>((_, no) => signal.addEventListener("abort", () => no(new Error("stopped")), { once: true }));
  stop.catch(() => {});

  let end: End;
  try {
    const r = await Promise.race([stop, plan.run({
      signal,
      load: <T,>() => (b.agent_state as T | null) ?? undefined,
      save: async (state) => void (await db()`update execution_branches set agent_state = ${json(state)} where id = ${b.id}`),
      log: async (stream, text) => { logs.text(stream, text); await logs.flush(); },
      shell: (command, timeoutS) => {
        signal.throwIfAborted();
        const left = Math.max(1, Math.ceil((b.deadline_at!.getTime() - Date.now()) / 1000));
        return virtax.exec(machine, ["/bin/sh", "-c", command], { cwd: workdir, env, timeoutS: Math.min(timeoutS, left) });
      },
    })]);
    end = r.exitCode === 0 ? { outcome: "COMPLETED", exitCode: 0 } : { outcome: "FAILED", exitCode: r.exitCode, error: "The agent did not finish the task" };
  } catch (error) {
    ctx.signal.throwIfAborted();
    if (cancel.signal.aborted) end = { outcome: "CANCELLED", exitCode: null };
    else if (late.aborted) end = { outcome: "TIMED_OUT", exitCode: null, error: `Stopped at the time limit of ${b.timeout_s} s` };
    else if (error instanceof InfraError && error.transient) throw error;
    else end = { outcome: "FAILED", exitCode: null, error: error instanceof Error ? error.message : String(error) };
  } finally {
    running = false;
  }
  await watch;
  await script(["finish", dir, String(end.exitCode ?? (end.outcome === "TIMED_OUT" ? 124 : 130))]);
  return end;
}

async function runFailed(orgId: string, id: string, message: string): Promise<void> {
  const b = await branchOf(id);
  if (!b || b.outcome) return;
  if (b.attempt < b.max_attempts && !b.cancel_requested && b.status !== "CHECKPOINTING") {
    await event(db(), { orgId, projectId: b.project_id, entity: "branch", id, type: "attempt_failed", message: `Attempt ${b.attempt} failed: ${message}`, data: { execution_id: b.execution_id } });
    await enqueue(db(), { orgId, type: "branch.retry", subject: id, maxAttempts: 20 });
    return;
  }
  await finish(orgId, b, b.cancel_requested ? "CANCELLED" : "FAILED", { error: message });
}

async function retry(ctx: Ctx): Promise<Step> {
  const b = await branchOf(ctx.job.subject_id);
  if (!b || b.outcome) return;
  await tryAgain(ctx, b, "the last machine was lost");
  await enqueue(db(), { orgId: ctx.orgId, type: "branch.run", subject: b.id, maxAttempts: 20 });
}

async function clean(ctx: Ctx): Promise<Step> {
  const b = await branchOf(ctx.job.subject_id);
  if (!b?.outcome || b.status === "CLEANED") return;
  if (b.status !== "CLEANING") await db()`update execution_branches set status = 'CLEANING' where id = ${b.id} and status = any(${sourcesOf("CLEANING")})`;
  const timings: Record<string, number> = {};
  await timed(timings, "cleanup_ms", async () => sweep(await ctx.virtax(), ctx.orgId, { type: "branch", id: b.id }));
  await db().begin(async (tx) => {
    await release(tx, "branch", b.id, b.measured);
    await tx`update execution_branches set status = 'CLEANED', timings = timings || ${json(timings)} where id = ${b.id} and status = 'CLEANING'`;
    await event(tx, { orgId: ctx.orgId, projectId: b.project_id, entity: "branch", id: b.id, type: "cleaned", message: `Branch ${b.label}'s machine, disk and network were removed`, data: { execution_id: b.execution_id } });
  });
}

export const branchHandlers: Record<string, Handler> = {
  "branch.run": { run, failed: runFailed },
  "branch.retry": { run: retry, failed: async (orgId, id, message) => { const b = await branchOf(id); if (b && !b.outcome) await finish(orgId, b, "FAILED", { error: message }); } },
  "branch.clean": { run: clean, failed: async (orgId, id, message) => log.error("branch cleanup gave up; the reconciler takes over", { orgId, id, message }) },
};
