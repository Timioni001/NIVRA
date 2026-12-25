import { db, json, type Db } from "../db/index.ts";
import { audit, event } from "../control/access.ts";
import { enqueue } from "../control/jobs.ts";
import { egressOf } from "../control/projects.ts";
import { release, reserve } from "../control/quotas.ts";
import { captureBuild, type CheckpointRow, type EnvironmentRow } from "../control/workloads.ts";
import { newId } from "../core/ids.ts";
import { InfraError } from "../virtax/errors.ts";
import { Permanent, opKey, record, sweep, timed, type Ctx, type Handler, type Step } from "./context.ts";
import { bringUp, giveIdentity } from "./machine.ts";

const SETUP_TIMEOUT_S = Number(process.env.NIVRA_SETUP_TIMEOUT_S ?? 1800);
const POINT_TIMEOUT_MS = 10 * 60_000;

const read = async (id: string) => (await db()<EnvironmentRow[]>`select * from environments where id = ${id}`)[0];
const say = (e: EnvironmentRow, orgId: string, type: string, message: string, data?: Record<string, unknown>) =>
  event(db(), { orgId, projectId: e.project_id, entity: "environment", id: e.id, type, message, data });

const quote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

async function provision(ctx: Ctx): Promise<Step> {
  const e = await read(ctx.job.subject_id);
  if (!e || !["CREATED", "PROVISIONING"].includes(e.status)) return;
  let checkpoint: CheckpointRow | undefined;
  if (e.source_checkpoint_id) {
    [checkpoint] = await db()<CheckpointRow[]>`select * from checkpoints where id = ${e.source_checkpoint_id}`;
    if (checkpoint?.status === "CAPTURING") return { again: 500 };
    if (checkpoint?.status !== "READY") throw new Permanent(`The checkpoint this environment starts from is not usable${checkpoint?.error ? `: ${checkpoint.error}` : "."}`);
  }
  if (e.status === "CREATED") {
    const room = await db().begin((tx) => reserve(tx, { usageId: newId("usg"), orgId: ctx.orgId, projectId: e.project_id, ownerType: "environment", ownerId: e.id, cpus: e.cpus, memoryMb: e.memory_mb }));
    if (!room) {
      if (!e.error) {
        await db()`update environments set error = 'Waiting for room within your organization''s limits' where id = ${e.id}`;
        await say(e, ctx.orgId, "waiting", "Waiting for room within your organization's limits");
      }
      return { again: 3000 };
    }
    if (!(await db()`update environments set status = 'PROVISIONING', error = null where id = ${e.id} and status = 'CREATED' returning id`).length) return;
    await say(e, ctx.orgId, "provisioning", checkpoint ? `Forking a machine from ${checkpoint.name}` : `Making a machine from ${e.image}`);
  }

  const virtax = await ctx.virtax();
  const timings: Record<string, number> = { ...e.timings };
  const m = await bringUp(virtax, {
    orgId: ctx.orgId, projectId: e.project_id, owner: { type: "environment", id: e.id }, attempt: 1, name: e.name, egress: await egressOf(e.network_policy_id),
    from: checkpoint ? { point: checkpoint.point_ref!, bootDisk: checkpoint.boot_disk_ref! } : { image: e.image, cpus: e.cpus, memoryMb: e.memory_mb },
  }, timings);
  ctx.signal.throwIfAborted();
  await db()`update environments set machine_ref = ${m.ref}, machine = ${json(m)}, timings = ${json(timings)} where id = ${e.id}`;
  await say(e, ctx.orgId, "machine_running", `Machine is running after ${((timings.network_ms! + timings.disk_ms! + timings.machine_ms!) / 1000).toFixed(1)} s`, timings);

  if (!e.setup_done) {
    if (checkpoint) await giveIdentity(virtax, m.ref, e.id.slice(-12));
    await timed(timings, "setup_ms", async () => {
      const made = await virtax.exec(m.ref, ["/bin/sh", "-c", `mkdir -p ${quote(e.workdir)}`], { timeoutS: 60 });
      if (made.code !== 0) throw new Permanent(`The working directory ${e.workdir} could not be made: ${made.stderr.slice(0, 300)}`);
      for (const f of e.files) await virtax.writeFile(m.ref, f.path, f.encoding === "base64" ? Buffer.from(f.content, "base64") : f.content, f.mode);
      for (const [i, command] of e.setup.entries()) {
        ctx.signal.throwIfAborted();
        const start = performance.now();
        const r = await virtax.exec(m.ref, ["/bin/sh", "-c", command], { cwd: e.workdir, env: e.env, timeoutS: SETUP_TIMEOUT_S });
        const output = `${r.stdout}${r.stderr}`.replaceAll("\0", "").slice(-4000);
        await say(e, ctx.orgId, "setup", `Setup step ${i + 1} of ${e.setup.length} exited with ${r.code}`, { command, exit_code: r.code, ms: Math.round(performance.now() - start), output });
        if (r.code !== 0) throw new Permanent(`Setup step ${i + 1} exited with ${r.code}: ${command.slice(0, 200)}\n${output.slice(-1000)}`);
      }
    });
  }
  await db().begin(async (tx) => {
    const [now] = await tx<EnvironmentRow[]>`update environments set status = 'READY', setup_done = true, ready_at = now(), timings = ${json(timings)}, error = null where id = ${e.id} and status = 'PROVISIONING' returning *`;
    if (!now) return;
    await event(tx, { orgId: ctx.orgId, projectId: e.project_id, entity: "environment", id: e.id, type: "ready", message: `${e.name} is ready`, data: timings });
    if (now.build_version_id) await captureBuild(tx, ctx.orgId, now);
  });
}

/** Marks a failure and asks for the machine to be cleaned up. The record stays, with the reason, until someone deletes it. */
async function environmentFailed(orgId: string, id: string, message: string): Promise<void> {
  await db().begin(async (tx) => {
    const [e] = await tx<EnvironmentRow[]>`update environments set status = 'FAILED', error = ${message} where id = ${id} and status not in ('DELETING','DELETED') returning *`;
    if (!e) return;
    if (e.build_version_id) await tx`update template_versions set status = 'FAILED', error = ${message} where id = ${e.build_version_id} and status <> 'DELETED'`;
    await event(tx, { orgId, projectId: e.project_id, entity: "environment", id, type: "failed", message });
    await enqueue(tx, { orgId, type: "environment.destroy", subject: id, maxAttempts: 50 });
  });
}

/** A stop or start that did not work never costs the disk: the environment goes back to where it was, with the reason. */
const wentBack = (from: string, to: string) => async (orgId: string, id: string, message: string) => {
  await db().begin(async (tx) => {
    const [e] = await tx<EnvironmentRow[]>`update environments set status = ${to}, error = ${message} where id = ${id} and status = ${from} returning *`;
    if (!e) return;
    if (to === "STOPPED") await release(tx, "environment", id);
    await event(tx, { orgId, projectId: e.project_id, entity: "environment", id, type: "failed", message });
  });
};

async function stop(ctx: Ctx): Promise<Step> {
  const e = await read(ctx.job.subject_id);
  if (e?.status !== "STOPPING" || !e.machine_ref) return;
  const virtax = await ctx.virtax();
  if ((await virtax.machine(e.machine_ref))?.phase !== "stopped") {
    await virtax.stop(e.machine_ref);
    await virtax.waitMachine(e.machine_ref, "stopped", 120_000);
  }
  await db().begin(async (tx) => {
    if (!(await tx`update environments set status = 'STOPPED' where id = ${e.id} and status = 'STOPPING' returning id`).length) return;
    await release(tx, "environment", e.id);
    await event(tx, { orgId: ctx.orgId, projectId: e.project_id, entity: "environment", id: e.id, type: "stopped", message: `${e.name} stopped. Its disk is kept.` });
  });
}

async function start(ctx: Ctx): Promise<Step> {
  const e = await read(ctx.job.subject_id);
  if (e?.status !== "STARTING" || !e.machine_ref) return;
  const room = await db().begin((tx) => reserve(tx, { usageId: newId("usg"), orgId: ctx.orgId, projectId: e.project_id, ownerType: "environment", ownerId: e.id, cpus: e.cpus, memoryMb: e.memory_mb }));
  if (!room) return { again: 3000 };
  const virtax = await ctx.virtax();
  if ((await virtax.machine(e.machine_ref))?.phase !== "running") {
    await virtax.start(e.machine_ref);
    await virtax.waitMachine(e.machine_ref, "running", 300_000);
  }
  await db()`update environments set status = 'READY', error = null where id = ${e.id} and status = 'STARTING'`;
  await say(e, ctx.orgId, "started", `${e.name} started again`);
}

/** Also cleans up after a failure: only an environment someone asked to delete ends as DELETED. */
async function destroy(ctx: Ctx): Promise<Step> {
  const e = await read(ctx.job.subject_id);
  if (!e || !["DELETING", "FAILED"].includes(e.status)) return;
  await sweep(await ctx.virtax(), ctx.orgId, { type: "environment", id: e.id });
  await db().begin(async (tx) => {
    await release(tx, "environment", e.id);
    const [gone] = await tx`update environments set status = 'DELETED', deleted_at = now() where id = ${e.id} and status = 'DELETING' returning id`;
    if (gone) await event(tx, { orgId: ctx.orgId, projectId: e.project_id, entity: "environment", id: e.id, type: "deleted", message: `${e.name} deleted` });
  });
}

const cleanupFailed = (what: string) => async (orgId: string, id: string, message: string) => {
  await audit({ orgId, system: "engine" }, "cleanup.failed", { type: what, id }, { message });
};

async function capture(ctx: Ctx): Promise<Step> {
  const [c] = await db()<CheckpointRow[]>`select * from checkpoints where id = ${ctx.job.subject_id}`;
  if (c?.status !== "CAPTURING") return;
  const e = await read(c.environment_id!);
  if (!e?.machine_ref) throw new Permanent("The environment this checkpoint was asked from is gone.");
  const virtax = await ctx.virtax();
  const timings: Record<string, number> = {};
  const commit = await commitOf(virtax, e.machine_ref, e.workdir);
  const point = await timed(timings, "capture_ms", async () => {
    const key = opKey(c.id, 1, "point");
    const ref = await virtax.ensurePoint({ opKey: key, orgId: ctx.orgId, name: c.name }, e.machine_ref!);
    await record(ctx.orgId, c.project_id, { type: "checkpoint", id: c.id }, "point", ref, key);
    return virtax.waitPoint(ref, POINT_TIMEOUT_MS);
  });
  await db().begin(async (tx) => {
    await tx`update checkpoints set status = 'READY', ready_at = now(), point_ref = ${point.ref}, boot_disk_ref = ${point.bootDisk ?? null}, machine_ref = ${e.machine_ref}, timings = ${json(timings)},
      metadata = metadata || ${json({ git_commit: commit })} where id = ${c.id} and status = 'CAPTURING'`;
    await tx`update environments set status = 'READY' where id = ${e.id} and status = 'CAPTURING'`;
    await event(tx, { orgId: ctx.orgId, projectId: c.project_id, entity: "checkpoint", id: c.id, type: "ready", message: `Captured ${c.name} from ${e.name}`, data: timings });
    if (!c.template_version_id || c.origin !== "template") return;
    const [v] = await tx<{ template_id: string; version: number }[]>`update template_versions set status = 'READY', ready_at = now() where id = ${c.template_version_id} and status = 'CAPTURING' returning template_id, version`;
    if (v) await event(tx, { orgId: ctx.orgId, projectId: c.project_id, entity: "template", id: v.template_id, type: "ready", message: `Version ${v.version} is ready`, data: timings });
    if (e.build_version_id === c.template_version_id) await retireBuild(tx, ctx.orgId, e.id);
  });
}

async function retireBuild(tx: Db, orgId: string, id: string): Promise<void> {
  if ((await tx`update environments set status = 'DELETING' where id = ${id} and status in ('READY','CAPTURING') returning id`).length) await enqueue(tx, { orgId, type: "environment.destroy", subject: id, maxAttempts: 50 });
}

async function captureFailed(orgId: string, id: string, message: string): Promise<void> {
  await db().begin(async (tx) => {
    const [c] = await tx<CheckpointRow[]>`update checkpoints set status = 'FAILED', error = ${message} where id = ${id} and status = 'CAPTURING' returning *`;
    if (!c) return;
    await event(tx, { orgId, projectId: c.project_id, entity: "checkpoint", id, type: "failed", message });
    await tx`update environments set status = 'READY' where id = ${c.environment_id} and status = 'CAPTURING'`;
    if (c.origin !== "template") return;
    await tx`update template_versions set status = 'FAILED', error = ${message} where id = ${c.template_version_id}`;
    const [build] = await tx<{ id: string }[]>`select id from environments where id = ${c.environment_id} and build_version_id = ${c.template_version_id}`;
    if (build) await retireBuild(tx, orgId, build.id);
  });
}

async function removeCheckpoint(ctx: Ctx): Promise<Step> {
  const [c] = await db()<CheckpointRow[]>`select * from checkpoints where id = ${ctx.job.subject_id}`;
  if (c?.status !== "DELETING") return;
  await sweep(await ctx.virtax(), ctx.orgId, { type: "checkpoint", id: c.id });
  await db()`update checkpoints set status = 'DELETED' where id = ${c.id}`;
  await event(db(), { orgId: ctx.orgId, projectId: c.project_id, entity: "checkpoint", id: c.id, type: "deleted", message: `Checkpoint ${c.name} deleted` });
}

/** The commit the workspace is on, when it is a git checkout. Its absence is not an error. */
export async function commitOf(virtax: Awaited<ReturnType<Ctx["virtax"]>>, machine: string, workdir: string): Promise<string | null> {
  try {
    const r = await virtax.exec(machine, ["/bin/sh", "-c", 'command -v git >/dev/null 2>&1 && git -C "$1" -c safe.directory="*" rev-parse HEAD', "sh", workdir], { timeoutS: 30 });
    return r.code === 0 && /^[0-9a-f]{40,64}\s*$/.test(r.stdout) ? r.stdout.trim() : null;
  } catch (error) {
    if (error instanceof InfraError && !error.transient) return null;
    throw error;
  }
}

export const environmentHandlers: Record<string, Handler> = {
  "environment.provision": { run: provision, failed: environmentFailed },
  "environment.stop": { run: stop, failed: wentBack("STOPPING", "READY") },
  "environment.start": { run: start, failed: wentBack("STARTING", "STOPPED") },
  "environment.destroy": { run: destroy, failed: cleanupFailed("environment") },
  "checkpoint.capture": { run: capture, failed: captureFailed },
  "checkpoint.delete": { run: removeCheckpoint, failed: cleanupFailed("checkpoint") },
};
