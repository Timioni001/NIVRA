import { db, json, type Db, type Tx } from "../db/index.ts";
import { conflict, invalid, notFound } from "../core/errors.ts";
import { newId } from "../core/ids.ts";
import { isFinished, type ExecState } from "../core/states.ts";
import type { CreateEnvironment, CreateExecution, CreateFork, CreateTemplate } from "../api/schemas.ts";
import { clusterOf } from "./cluster.ts";
import { audit, event, owned, project, type Actor } from "./access.ts";
import { enqueue } from "./jobs.ts";
import { egressOf } from "./projects.ts";
import { fits, quotasOf } from "./quotas.ts";

export interface CheckpointRow { id: string; project_id: string; name: string; origin: string; status: string; point_ref: string | null; boot_disk_ref: string | null; machine_ref: string | null; cpus: number; memory_mb: number; metadata: Record<string, unknown>; environment_id: string | null; branch_id: string | null; template_version_id: string | null; error: string | null }
export interface EnvironmentRow { id: string; project_id: string; name: string; status: string; image: string; cpus: number; memory_mb: number; workdir: string; env: Record<string, string>; setup: string[]; setup_done: boolean; files: { path: string; content: string; encoding: "utf8" | "base64"; mode: number }[]; network_policy_id: string | null; source_checkpoint_id: string | null; build_version_id: string | null; fork_group_id: string | null; machine_ref: string | null; timings: Record<string, number>; error: string | null; created_by: string | null; ttl_at: Date | null }

const SECRETIVE = /(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL)/i;

/** A point keeps memory and disks, so anything given to an environment ends up in every fork of it. */
function refuseSecrets(env: Record<string, string>): void {
  const bad = Object.keys(env).filter((k) => SECRETIVE.test(k));
  if (bad.length) throw invalid(`${bad.join(", ")} looks like a credential. A checkpoint would copy it into every fork. Save it as a project secret and give it to an execution instead.`);
}

async function policyOf(actor: Actor, projectId: string, policyId: string | null | undefined): Promise<string | null> {
  if (!policyId) return null;
  const p = await owned<{ id: string; project_id: string }>(actor, "network_policies", policyId);
  if (p.project_id !== projectId) throw notFound("network policy");
  return p.id;
}

async function usable(actor: Actor, projectId: string, id: string, on: Db): Promise<CheckpointRow> {
  const c = await owned<CheckpointRow>(actor, "checkpoints", id, {}, on);
  if (c.project_id !== projectId) throw notFound("checkpoint");
  if (c.status !== "READY" && c.status !== "CAPTURING") throw conflict(`The checkpoint ${c.name} is ${c.status.toLowerCase()} and can't be used.`);
  return c;
}

async function newCheckpoint(tx: Tx, actor: Actor, c: { projectId: string; name: string; origin: "environment" | "branch" | "template" | "fork"; env: EnvironmentRow; versionId?: string }): Promise<string> {
  const id = newId("cpt");
  await tx`insert into checkpoints (id, project_id, name, origin, parent_id, environment_id, template_version_id, cpus, memory_mb, metadata, created_by)
    values (${id}, ${c.projectId}, ${c.name}, ${c.origin}, ${c.env.source_checkpoint_id}, ${c.env.id}, ${c.versionId ?? null}, ${c.env.cpus}, ${c.env.memory_mb}, ${json({ image: c.env.image, workdir: c.env.workdir, env: c.env.env, setup: c.env.setup })}, ${actor.userId})`;
  await tx`update environments set status = 'CAPTURING' where id = ${c.env.id}`;
  await enqueue(tx, { orgId: actor.orgId, type: "checkpoint.capture", subject: id });
  await event(tx, { orgId: actor.orgId, projectId: c.projectId, entity: "checkpoint", id, type: "requested", message: `Checkpoint ${c.name} requested from ${c.env.name}` });
  return id;
}

interface Source { checkpointId: string; checkpoint: CheckpointRow | null; cpus: number; memoryMb: number; workdir: string; kind: "template" | "environment" | "checkpoint"; id: string; label: string; versionId: string | null; parentExecutionId: string | null; env: Record<string, string>; image: string }

/** Turns whatever a caller wants to start from into the one thing forks are made from: a checkpoint. */
async function resolve(tx: Tx, actor: Actor, projectId: string, source: CreateExecution["source"]): Promise<Source> {
  const from = async (c: CheckpointRow) => {
    const [b] = c.branch_id ? await tx<{ execution_id: string }[]>`select execution_id from execution_branches where id = ${c.branch_id}` : [];
    return { checkpointId: c.id, checkpoint: c, cpus: c.cpus, memoryMb: c.memory_mb, workdir: String(c.metadata.workdir ?? "/workspace"), env: (c.metadata.env ?? {}) as Record<string, string>, image: String(c.metadata.image ?? "unknown"), parentExecutionId: b?.execution_id ?? null };
  };
  if ("template_id" in source) {
    const t = await owned<{ id: string; project_id: string; name: string; deleted_at: Date | null }>(actor, "templates", source.template_id, {}, tx);
    if (t.project_id !== projectId || t.deleted_at) throw notFound("template");
    const [v] = await tx<{ id: string; version: number; checkpoint_id: string }[]>`select id, version, checkpoint_id from template_versions where template_id = ${t.id} and status = 'READY' ${source.version ? tx`and version = ${source.version}` : tx``} order by version desc limit 1`;
    if (!v) throw conflict(source.version ? `Version ${source.version} of ${t.name} isn't ready.` : `The template ${t.name} has no ready version yet.`);
    return { ...(await from(await usable(actor, projectId, v.checkpoint_id, tx))), kind: "template", id: t.id, label: `${t.name} v${v.version}`, versionId: v.id };
  }
  if ("checkpoint_id" in source) {
    const c = await usable(actor, projectId, source.checkpoint_id, tx);
    return { ...(await from(c)), kind: "checkpoint", id: c.id, label: c.name, versionId: c.template_version_id };
  }
  const e = await owned<EnvironmentRow>(actor, "environments", source.environment_id, {}, tx);
  if (e.project_id !== projectId) throw notFound("environment");
  const [locked] = await tx<{ status: string }[]>`select status from environments where id = ${e.id} for update`;
  if (locked!.status !== "READY") throw conflict(`${e.name} is ${locked!.status.toLowerCase()}. An environment has to be ready before you can fork it.`);
  const checkpointId = await newCheckpoint(tx, actor, { projectId, name: `Fork point of ${e.name}`.slice(0, 60), origin: "fork", env: e });
  return { checkpointId, checkpoint: null, cpus: e.cpus, memoryMb: e.memory_mb, workdir: e.workdir, env: e.env, image: e.image, kind: "environment", id: e.id, label: e.name, versionId: null, parentExecutionId: null };
}

// ---- environments

const ttl = (minutes?: number) => (minutes ? new Date(Date.now() + minutes * 60_000) : null);

export async function createEnvironment(actor: Actor, input: CreateEnvironment) {
  await project(actor, input.project_id, { write: true });
  refuseSecrets(input.env);
  const policy = await policyOf(actor, input.project_id, input.network_policy_id);
  const id = newId("env");
  await db().begin(async (tx) => {
    const s = input.image ? undefined : await resolve(tx, actor, input.project_id, input.template_id ? { template_id: input.template_id } : { checkpoint_id: input.checkpoint_id! });
    const cpus = s?.cpus ?? input.cpus ?? 1;
    const memory = s?.memoryMb ?? input.memory_mb ?? 512;
    fits(await quotasOf(tx, actor.orgId), { cpus, memory_mb: memory });
    await tx`insert into environments (id, project_id, name, image, cpus, memory_mb, workdir, env, setup, files, network_policy_id, source_checkpoint_id, ttl_at, created_by)
      values (${id}, ${input.project_id}, ${input.name}, ${input.image ?? s!.image}, ${cpus}, ${memory}, ${s?.workdir ?? input.workdir}, ${json({ ...s?.env, ...input.env })}, ${json(input.setup)}, ${json(input.files)}, ${policy}, ${s?.checkpointId ?? null}, ${ttl(input.ttl_minutes)}, ${actor.userId})`;
    await enqueue(tx, { orgId: actor.orgId, type: "environment.provision", subject: id });
    await event(tx, { orgId: actor.orgId, projectId: input.project_id, entity: "environment", id, type: "created", message: `Environment ${input.name} created` });
    await audit(actor, "environment.create", { type: "environment", id }, { image: input.image, source: s?.label }, tx);
  });
  return owned<EnvironmentRow>(actor, "environments", id);
}

export async function actOnEnvironment(actor: Actor, id: string, act: "start" | "stop" | "destroy"): Promise<EnvironmentRow> {
  const e = await owned<EnvironmentRow>(actor, "environments", id, { write: true });
  await db().begin(async (tx) => {
    const [now] = await tx<{ status: string }[]>`select status from environments where id = ${id} for update`;
    const from = { start: ["STOPPED"], stop: ["READY"], destroy: ["CREATED", "PROVISIONING", "READY", "STOPPED", "FAILED", "STOPPING", "STARTING"] }[act];
    if (act === "destroy" && (now!.status === "DELETING" || now!.status === "DELETED")) return;
    if (!from.includes(now!.status)) throw conflict(now!.status === "CAPTURING" ? "A checkpoint of this environment is being captured. Try again in a moment." : `You can't ${act} an environment that is ${now!.status.toLowerCase()}.`);
    await tx`update environments set status = ${{ start: "STARTING", stop: "STOPPING", destroy: "DELETING" }[act]}, error = null where id = ${id}`;
    await enqueue(tx, { orgId: actor.orgId, type: `environment.${act}`, subject: id, maxAttempts: act === "destroy" ? 50 : 5 });
    await event(tx, { orgId: actor.orgId, projectId: e.project_id, entity: "environment", id, type: `${act}_requested`, message: `${actor.name} asked to ${act} ${e.name}` });
    await audit(actor, `environment.${act}`, { type: "environment", id }, {}, tx);
  });
  return owned<EnvironmentRow>(actor, "environments", id);
}

/** Runs one command inside the environment's machine. Nothing here is ever run by the control plane itself. */
export async function execInEnvironment(actor: Actor, id: string, input: { command: string; timeout_s: number }) {
  const e = await owned<EnvironmentRow>(actor, "environments", id, { write: true });
  if (e.status !== "READY" || !e.machine_ref) throw conflict(`${e.name} is ${e.status.toLowerCase()}. Commands run only in a ready environment.`);
  await audit(actor, "environment.exec", { type: "environment", id }, { command: input.command.slice(0, 500) });
  const started = Date.now();
  const r = await (await clusterOf(actor.orgId)).exec(e.machine_ref, ["/bin/sh", "-c", input.command], { cwd: e.workdir, env: e.env, timeoutS: input.timeout_s });
  const cap = (s: string) => (s.length > 200_000 ? `${s.slice(0, 200_000)}\n[output cut at 200,000 characters]` : s);
  return { exit_code: r.code, stdout: cap(r.stdout), stderr: cap(r.stderr), duration_ms: Date.now() - started };
}

export async function setEnvironmentPolicy(actor: Actor, id: string, policyId: string | null) {
  const e = await owned<EnvironmentRow>(actor, "environments", id, { write: true });
  await policyOf(actor, e.project_id, policyId);
  if (!["READY", "STOPPED", "CREATED"].includes(e.status)) throw conflict(`${e.name} is ${e.status.toLowerCase()}. Try again when it is ready.`);
  if (e.machine_ref) await (await clusterOf(actor.orgId)).setEgress(e.machine_ref, await egressOf(policyId));
  await db()`update environments set network_policy_id = ${policyId} where id = ${id}`;
  await audit(actor, "environment.set_policy", { type: "environment", id }, { policy: policyId });
  return owned<EnvironmentRow>(actor, "environments", id);
}

// ---- templates

export async function createTemplate(actor: Actor, input: CreateTemplate) {
  await project(actor, input.project_id, { write: true });
  refuseSecrets(input.env);
  const policy = await policyOf(actor, input.project_id, input.network_policy_id);
  const versionId = newId("tpv");
  const templateId = await db().begin(async (tx) => {
    await tx`select 1 from projects where id = ${input.project_id} for update`;
    const [had] = await tx<{ id: string }[]>`select id from templates where project_id = ${input.project_id} and name = ${input.name} and deleted_at is null`;
    const tid = had?.id ?? newId("tpl");
    if (!had) await tx`insert into templates (id, project_id, name, description) values (${tid}, ${input.project_id}, ${input.name}, ${input.description})`;
    else if (input.description) await tx`update templates set description = ${input.description} where id = ${tid}`;
    const [n] = await tx<{ v: number }[]>`select coalesce(max(version), 0)::int + 1 as v from template_versions where template_id = ${tid}`;
    if (input.environment_id) {
      const e = await owned<EnvironmentRow>(actor, "environments", input.environment_id, {}, tx);
      if (e.project_id !== input.project_id) throw notFound("environment");
      const [now] = await tx<{ status: string }[]>`select status from environments where id = ${e.id} for update`;
      if (now!.status !== "READY") throw conflict(`${e.name} is ${now!.status.toLowerCase()}. It has to be ready before you can save it as a template.`);
      await tx`insert into template_versions (id, template_id, version, status, base_image, cpus, memory_mb, workdir, env, setup, network_policy_id, source_environment_id, created_by)
        values (${versionId}, ${tid}, ${n!.v}, 'CAPTURING', ${e.image}, ${e.cpus}, ${e.memory_mb}, ${e.workdir}, ${json(e.env)}, ${json(e.setup)}, ${e.network_policy_id}, ${e.id}, ${actor.userId})`;
      const cpt = await newCheckpoint(tx, actor, { projectId: input.project_id, name: `${input.name} v${n!.v}`, origin: "template", env: e, versionId });
      await tx`update template_versions set checkpoint_id = ${cpt} where id = ${versionId}`;
    } else {
      fits(await quotasOf(tx, actor.orgId), { cpus: input.cpus, memory_mb: input.memory_mb });
      const envId = newId("env");
      await tx`insert into template_versions (id, template_id, version, base_image, cpus, memory_mb, workdir, env, setup, network_policy_id, source_environment_id, created_by)
        values (${versionId}, ${tid}, ${n!.v}, ${input.image!}, ${input.cpus}, ${input.memory_mb}, ${input.workdir}, ${json(input.env)}, ${json(input.setup)}, ${policy}, ${envId}, ${actor.userId})`;
      await tx`insert into environments (id, project_id, name, image, cpus, memory_mb, workdir, env, setup, files, network_policy_id, build_version_id, created_by)
        values (${envId}, ${input.project_id}, ${`Build of ${input.name} v${n!.v}`.slice(0, 60)}, ${input.image!}, ${input.cpus}, ${input.memory_mb}, ${input.workdir}, ${json(input.env)}, ${json(input.setup)}, ${json(input.files)}, ${policy}, ${versionId}, ${actor.userId})`;
      await enqueue(tx, { orgId: actor.orgId, type: "environment.provision", subject: envId });
    }
    await event(tx, { orgId: actor.orgId, projectId: input.project_id, entity: "template", id: tid, type: "build_started", message: `Building ${input.name} v${n!.v}` });
    await audit(actor, "template.create", { type: "template", id: tid }, { version: n!.v }, tx);
    return tid;
  });
  return { template_id: templateId, version_id: versionId };
}

/** What a build does once its machine is ready: capture it. Runs in the engine's transaction. */
export async function captureBuild(tx: Tx, orgId: string, env: EnvironmentRow): Promise<void> {
  const [v] = await tx<{ id: string; version: number; name: string; checkpoint_id: string | null }[]>`select v.id, v.version, t.name, v.checkpoint_id from template_versions v join templates t on t.id = v.template_id where v.id = ${env.build_version_id} for update of v`;
  if (!v || v.checkpoint_id) return;
  const actor = { orgId, userId: env.created_by } as Actor;
  const cpt = await newCheckpoint(tx, actor, { projectId: env.project_id, name: `${v.name} v${v.version}`.slice(0, 60), origin: "template", env, versionId: v.id });
  await tx`update template_versions set status = 'CAPTURING', checkpoint_id = ${cpt} where id = ${v.id}`;
}

export async function deleteTemplate(actor: Actor, id: string): Promise<void> {
  const t = await owned<{ id: string; project_id: string; name: string; deleted_at: Date | null }>(actor, "templates", id, { write: true });
  if (t.deleted_at) throw notFound("template");
  await db().begin(async (tx) => {
    const versions = await tx<{ id: string; status: string; checkpoint_id: string | null }[]>`select id, status, checkpoint_id from template_versions where template_id = ${id} for update`;
    if (versions.some((v) => v.status === "BUILDING" || v.status === "CAPTURING")) throw conflict("A version of this template is still being built. Wait for it to finish.");
    for (const v of versions) if (v.checkpoint_id) await dropCheckpoint(tx, actor, v.checkpoint_id);
    await tx`update template_versions set status = 'DELETED' where template_id = ${id}`;
    await tx`update templates set deleted_at = now() where id = ${id}`;
    await event(tx, { orgId: actor.orgId, projectId: t.project_id, entity: "template", id, type: "deleted", message: `Template ${t.name} deleted` });
    await audit(actor, "template.delete", { type: "template", id }, {}, tx);
  });
}

// ---- checkpoints

export async function createCheckpoint(actor: Actor, input: { environment_id: string; name: string }) {
  const e = await owned<EnvironmentRow>(actor, "environments", input.environment_id, { write: true });
  const id = await db().begin(async (tx) => {
    const [now] = await tx<{ status: string }[]>`select status from environments where id = ${e.id} for update`;
    if (now!.status !== "READY") throw conflict(`${e.name} is ${now!.status.toLowerCase()}. It has to be ready before you can capture it.`);
    const cpt = await newCheckpoint(tx, actor, { projectId: e.project_id, name: input.name, origin: "environment", env: e });
    await audit(actor, "checkpoint.create", { type: "checkpoint", id: cpt }, { environment: e.id }, tx);
    return cpt;
  });
  return owned<CheckpointRow>(actor, "checkpoints", id);
}

async function dropCheckpoint(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [c] = await tx<CheckpointRow[]>`select * from checkpoints where id = ${id} for update`;
  if (!c || c.status === "DELETING" || c.status === "DELETED") return;
  const [waiting] = await tx`
    select 1 from environments where source_checkpoint_id = ${id} and status in ('CREATED','PROVISIONING')
    union all select 1 from execution_branches b join executions e on e.id = b.execution_id where e.checkpoint_id = ${id} and b.outcome is null limit 1`;
  if (waiting) throw conflict(`Work is still starting from ${c.name}. Wait for it to finish or cancel it first.`);
  await tx`update checkpoints set status = 'DELETING' where id = ${id}`;
  await enqueue(tx, { orgId: actor.orgId, type: "checkpoint.delete", subject: id, maxAttempts: 50 });
}

export async function deleteCheckpoint(actor: Actor, id: string): Promise<void> {
  const c = await owned<CheckpointRow>(actor, "checkpoints", id, { write: true });
  await db().begin(async (tx) => {
    const [version] = await tx`select 1 from template_versions where checkpoint_id = ${id} and status in ('READY','CAPTURING')`;
    if (version) throw conflict("A template uses this checkpoint. Delete the template instead.");
    if (c.status === "CAPTURING") throw conflict("This checkpoint is still being captured. Try again in a moment.");
    await dropCheckpoint(tx, actor, id);
    await audit(actor, "checkpoint.delete", { type: "checkpoint", id }, {}, tx);
  });
}

// ---- executions

const LABEL = (i: number) => String.fromCharCode(65 + i);

export async function createExecution(actor: Actor, input: CreateExecution) {
  await project(actor, input.project_id, { write: true });
  refuseSecrets(input.env);
  if (input.secrets.length && input.branches.some((b) => b.checkpoint !== "never")) throw invalid("A checkpoint keeps the machine's memory, so it could keep your secrets. Turn off either the secrets or the branch checkpoints.");
  if (input.secrets.length) {
    const have = await db()<{ name: string }[]>`select name from project_secrets where project_id = ${input.project_id} and name = any(${input.secrets})`;
    const missing = input.secrets.filter((s) => !have.some((h) => h.name === s));
    if (missing.length) throw invalid(`This project has no secret named ${missing.join(", ")}.`);
  }
  for (const b of input.branches) {
    if (b.agent.kind !== "model") continue;
    const [p] = await db()`select 1 from model_providers where id = ${b.agent.provider_id} and org_id = ${actor.orgId}`;
    if (!p) throw notFound("model provider");
  }
  const policies = await Promise.all(input.branches.map((b) => policyOf(actor, input.project_id, b.network_policy_id)));
  const id = newId("exe");
  await db().begin(async (tx) => {
    const s = await resolve(tx, actor, input.project_id, input.source);
    const q = await quotasOf(tx, actor.orgId);
    for (const b of input.branches) fits(q, { cpus: s.cpus, memory_mb: s.memoryMb, timeout_s: b.timeout_s });
    const config = { env: { ...s.env, ...input.env }, secrets: input.secrets, workdir: input.workdir ?? s.workdir, collect_patch: input.collect_patch, artifact_paths: input.artifact_paths, branches: input.branches, source: input.source };
    await tx`insert into executions (id, project_id, name, status, source_kind, source_id, source_label, checkpoint_id, template_version_id, parent_execution_id, config, created_by)
      values (${id}, ${input.project_id}, ${input.name}, 'QUEUED', ${s.kind}, ${s.id}, ${s.label}, ${s.checkpointId}, ${s.versionId}, ${s.parentExecutionId}, ${json(config)}, ${actor.userId})`;
    for (const [i, b] of input.branches.entries()) {
      const bid = newId("brn");
      await tx`insert into execution_branches (id, execution_id, project_id, label, name, task, agent, status, cpus, memory_mb, timeout_s, max_attempts, checkpoint_mode, network_policy_id)
        values (${bid}, ${id}, ${input.project_id}, ${LABEL(i)}, ${b.name}, ${b.task}, ${json(b.agent)}, 'QUEUED', ${s.cpus}, ${s.memoryMb}, ${b.timeout_s}, ${b.max_attempts}, ${b.checkpoint}, ${policies[i]!})`;
      await enqueue(tx, { orgId: actor.orgId, type: "branch.run", subject: bid, maxAttempts: 20 });
      await event(tx, { orgId: actor.orgId, projectId: input.project_id, entity: "branch", id: bid, type: "queued", message: `Branch ${LABEL(i)} queued: ${b.name}`, data: { execution_id: id } });
    }
    await event(tx, { orgId: actor.orgId, projectId: input.project_id, entity: "execution", id, type: "submitted", message: `${input.name} submitted with ${input.branches.length} ${input.branches.length === 1 ? "branch" : "branches"} from ${s.label}` });
    await audit(actor, "execution.submit", { type: "execution", id }, { branches: input.branches.length, source: s.label }, tx);
  });
  return { id };
}

/** Submits the recorded configuration again, from the same checkpoint. */
export async function rerunExecution(actor: Actor, id: string) {
  const e = await owned<{ id: string; project_id: string; name: string; checkpoint_id: string | null; config: CreateExecution }>(actor, "executions", id, { write: true });
  const [c] = e.checkpoint_id ? await db()<{ status: string }[]>`select status from checkpoints where id = ${e.checkpoint_id}` : [];
  if (c?.status !== "READY") throw conflict("The checkpoint this execution started from is gone, so its machine state can't be reproduced.");
  const { env, secrets, workdir, collect_patch, artifact_paths, branches } = e.config;
  const next = await createExecution(actor, { project_id: e.project_id, name: `Rerun of ${e.name.replace(/^Rerun of /, "")}`.slice(0, 60), source: { checkpoint_id: e.checkpoint_id! }, env, secrets, workdir, collect_patch, artifact_paths, branches });
  await db()`update executions set parent_execution_id = ${id} where id = ${next.id}`;
  return next;
}

export async function cancel(actor: Actor, target: { executionId: string } | { branchId: string }): Promise<void> {
  const branch = "branchId" in target ? await owned<{ id: string; project_id: string; execution_id: string }>(actor, "execution_branches", target.branchId, { write: true }) : undefined;
  const executionId = branch?.execution_id ?? (target as { executionId: string }).executionId;
  const e = await owned<{ project_id: string; name: string }>(actor, "executions", executionId, { write: true });
  await db().begin(async (tx) => {
    const rows = await tx<{ id: string; label: string; status: ExecState }[]>`select id, label, status from execution_branches where execution_id = ${executionId} ${branch ? tx`and id = ${branch.id}` : tx``} for update`;
    const open = rows.filter((r) => !isFinished(r.status));
    if (!open.length) throw conflict(branch ? "This branch has already finished." : "This execution has already finished.");
    for (const r of open) {
      await tx`update execution_branches set cancel_requested = true where id = ${r.id}`;
      // The branch's own job notices the request; bring it forward if it waits for room or a retry.
      await tx`update jobs set run_at = now() where type = 'branch.run' and subject_id = ${r.id} and status = 'queued'`;
      await event(tx, { orgId: actor.orgId, projectId: e.project_id, entity: "branch", id: r.id, type: "cancel_requested", message: `${actor.name} cancelled branch ${r.label}`, data: { execution_id: executionId } });
    }
    await audit(actor, branch ? "branch.cancel" : "execution.cancel", { type: branch ? "branch" : "execution", id: branch?.id ?? executionId }, {}, tx);
  });
}

// ---- forks: independent environments from one checkpoint, kept until someone destroys them

export async function createFork(actor: Actor, input: CreateFork) {
  await project(actor, input.project_id, { write: true });
  const policy = await policyOf(actor, input.project_id, input.network_policy_id);
  const id = newId("frk");
  const environments = await db().begin(async (tx) => {
    const s = await resolve(tx, actor, input.project_id, input.source);
    fits(await quotasOf(tx, actor.orgId), { cpus: s.cpus, memory_mb: s.memoryMb });
    await tx`insert into fork_groups (id, project_id, name, checkpoint_id, created_by) values (${id}, ${input.project_id}, ${input.name}, ${s.checkpointId}, ${actor.userId})`;
    const made: string[] = [];
    for (let i = 0; i < input.count; i++) {
      const env = newId("env");
      await tx`insert into environments (id, project_id, name, image, cpus, memory_mb, workdir, env, network_policy_id, source_checkpoint_id, fork_group_id, ttl_at, created_by)
        values (${env}, ${input.project_id}, ${`${input.name} ${LABEL(i)}`.slice(0, 60)}, ${s.image}, ${s.cpus}, ${s.memoryMb}, ${s.workdir}, ${json(s.env)}, ${policy}, ${s.checkpointId}, ${id}, ${ttl(input.ttl_minutes)}, ${actor.userId})`;
      await enqueue(tx, { orgId: actor.orgId, type: "environment.provision", subject: env, maxAttempts: 20 });
      made.push(env);
    }
    await event(tx, { orgId: actor.orgId, projectId: input.project_id, entity: "fork", id, type: "created", message: `Forking ${s.label} into ${input.count} ${input.count === 1 ? "environment" : "environments"}` });
    await audit(actor, "fork.create", { type: "fork", id }, { count: input.count, source: s.label }, tx);
    return made;
  });
  return { id, environments };
}
