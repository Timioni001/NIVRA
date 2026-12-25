import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { before, test } from "node:test";
import { InfraError } from "../src/virtax/errors.ts";
import { compare, reconcile } from "../src/engine/reconcile.ts";
import { command, connect, db, person, prepared, settled, sim, until, worker, type Call } from "./support/world.ts";

let call: Call, project: string, template: string;
let w = worker();
before(async () => { ({ call } = await person()); await connect(call); ({ project, template } = await prepared(call)); });
const submit = async (branches: object[], more: object = {}) => { const r = await call("POST", "/executions", { project_id: project, name: "Run", source: { template_id: template }, branches, ...more }); assert.equal(r.status, 202, JSON.stringify(r.body)); return r.body; };
const logs = async (branch: string) => (await call("GET", `/branches/${branch}/logs?limit=2000`)).body.lines.map((l: { line: string }) => l.line) as string[];
const running = (id: string) => until("a running branch", async () => { const e = (await call("GET", `/executions/${id}`)).body; return e.branches.every((b: { status: string }) => b.status === "RUNNING") && e; });
const branchMachines = () => sim.of("machine").filter((m) => m.opKey.startsWith("brn_"));

test("four branches start from the same files, work alone, and leave patches, results and nothing else", async () => {
  const e = await submit(["A", "B", "C", "D"].map((n) => ({ name: n, agent: command(`cat note.txt; sleep 1; echo ${n} >> note.txt; echo '{"summary":"${n} done","tests":{"passed":1,"failed":0}}' > $NIVRA_RESULT`) })));
  await running(e.id);
  assert.equal(branchMachines().length, 4, "all four at the same time, each on its own machine");
  const done = await settled(call, e.id);
  assert.equal(done.status, "COMPLETED");
  for (const b of done.branches) {
    assert.equal(b.outcome, "COMPLETED");
    assert.equal(b.result.summary, `${b.name} done`);
    assert.deepEqual(await logs(b.id), ["first"], "no branch saw another's change");
    const files = (await call("GET", `/artifacts?branch_id=${b.id}`)).body.data as { id: string; path: string }[];
    const patch = String((await call("GET", `/artifacts/${files.find((f) => f.path === "changes.patch")!.id}/content`)).body);
    assert.match(patch, new RegExp(`^\\+${b.name}$`, "m"));
    assert.equal((patch.match(/^\+[A-D]$/gm) ?? []).length, 1);
    assert.ok(b.timings.fork_ms >= 0 && b.timings.run_ms >= 1000);
  }
  assert.equal(branchMachines().length, 0);
  assert.equal((await db()`select 1 from resource_usage where ended_at is null and owner_type = 'branch'`).length, 0);
});

test("a kept branch can be opened again, and its checkpoint knows where it came from", async () => {
  const e = await submit([{ name: "Keep", agent: command("echo kept > /workspace/kept.txt"), checkpoint: "success" }, { name: "Fails", agent: command("exit 3"), checkpoint: "success" }]);
  const done = await settled(call, e.id);
  const [kept, failed] = done.branches;
  assert.equal(failed.exit_code, 3);
  assert.equal(failed.checkpoint_id, null);
  const c = (await call("GET", `/checkpoints/${kept.checkpoint_id}`)).body;
  assert.equal(c.origin, "branch");
  assert.equal(c.parent_id, done.checkpoint_id);
  const env = (await call("POST", "/environments", { project_id: project, name: "Restored", checkpoint_id: c.id })).body;
  await until("the environment", async () => (await call("GET", `/environments/${env.id}`)).body.status === "READY");
  assert.equal((await call("POST", `/environments/${env.id}/exec`, { command: "cat /workspace/kept.txt" })).body.stdout, "kept\n");
  // Destroying what was restored leaves the checkpoint usable.
  await call("DELETE", `/environments/${env.id}`);
  await until("removal", async () => (await call("GET", `/environments/${env.id}`)).body.status === "DELETED");
  assert.equal((await call("GET", `/checkpoints/${c.id}`)).body.status, "READY");
});

test("cancel stops the work, and the time limit does too", async () => {
  const e = await submit([{ name: "Long", agent: command("echo began; sleep 60") }]);
  const { branches: [b] } = await running(e.id);
  await until("the first line", async () => (await logs(b.id)).includes("began"));
  assert.equal((await call("POST", `/executions/${e.id}/cancel`, {})).status, 202);
  assert.equal((await settled(call, e.id)).status, "CANCELLED");
  const late = await submit([{ name: "Slow", agent: command("sleep 60"), timeout_s: 5 }]);
  const done = await settled(call, late.id);
  assert.equal(done.status, "TIMED_OUT");
  assert.match(done.branches[0].error, /time limit of 5 s/);
  assert.equal(branchMachines().length, 0);
});

test("when a worker dies, the next one follows the same command and every line is stored once", async () => {
  const e = await submit([{ name: "Survivor", agent: command('echo run >> "$NIVRA_ARTIFACTS/starts.txt"; for i in 1 2 3 4 5 6 7 8; do echo "line $i"; sleep 0.5; done') }]);
  const { branches: [b] } = await running(e.id);
  await until("some output", async () => (await logs(b.id)).length >= 2);
  const machine = branchMachines()[0]!.ref;
  w.crash();
  w = worker();
  const done = await settled(call, e.id);
  assert.equal(done.status, "COMPLETED");
  assert.equal(done.branches[0].attempt, 1);
  assert.equal(done.branches[0].machine_ref, machine);
  assert.deepEqual((await logs(b.id)).filter((l) => l.startsWith("line")), Array.from({ length: 8 }, (_, i) => `line ${i + 1}`));
  const starts = (await call("GET", `/artifacts?branch_id=${b.id}`)).body.data.find((f: { path: string }) => f.path === "starts.txt");
  assert.equal((await call("GET", `/artifacts/${starts.id}/content`)).body, "run\n", "the command was started once");
});

test("a machine that is lost costs one attempt, and the next starts from the checkpoint", async () => {
  const e = await submit([{ name: "Retry", agent: command('echo touched >> note.txt; if [ "$(wc -l < note.txt)" -gt 2 ]; then exit 9; fi; sleep 3'), max_attempts: 2 }]);
  await running(e.id);
  const [m] = branchMachines();
  await sim.end(m!.ref);
  sim.things.delete(m!.ref);
  const done = await settled(call, e.id, 40_000);
  assert.equal(done.status, "COMPLETED");
  assert.equal(done.branches[0].attempt, 2);
});

test("a machine that restarts under a task is noticed", async () => {
  const e = await submit([{ name: "Reboot", agent: command("sleep 30") }]);
  const { branches: [b] } = await running(e.id);
  const m = branchMachines()[0]!;
  const boot = `${m.dir}/nivra/run/${b.id}-1/boot`;
  await until("the runner", async () => (await readFile(boot, "utf8").catch(() => "")) !== "");
  await writeFile(boot, "another-boot\n");
  await sim.end(m.ref);
  const done = await settled(call, e.id);
  assert.equal(done.status, "FAILED");
  assert.match(done.branches[0].error, /restarted while the task was running/);
});

test("short trouble with the cluster is waited out, and a lasting refusal is reported", async () => {
  sim.failures.ensureFork = [new InfraError("unavailable", "unavailable", "Virtax could not start a machine: away")];
  const e = await submit([{ name: "Again", agent: command("true") }]);
  assert.equal((await settled(call, e.id)).status, "COMPLETED");
  sim.failures.ensureFork = [new InfraError("invalid", "bad", "Virtax could not start a machine: refused")];
  const no = await settled(call, (await submit([{ name: "No", agent: command("true") }])).id);
  assert.equal(no.status, "FAILED");
  assert.match(no.branches[0].error, /refused/);
  assert.equal(sim.of("disk").filter((d) => d.opKey.startsWith("brn_")).length, 0, "what was made on the way is removed");
});

test("work over the limit waits for room", async () => {
  const quota = (n: number) => call("PUT", "/quotas", { max_machines: n, max_cpus: 100, max_memory_mb: 100_000, max_timeout_s: 3600 });
  await until("every machine to go", async () => (await call("GET", "/usage")).body.now.machines === 0);
  await quota(1);
  const e = await submit([{ name: "1", agent: command("sleep 1") }, { name: "2", agent: command("sleep 1") }]);
  let most = 0;
  const done = await until("both", async () => { most = Math.max(most, branchMachines().length); const x = (await call("GET", `/executions/${e.id}`)).body; return x.branches.every((b: { status: string }) => b.status === "CLEANED") && x; });
  await quota(50);
  assert.equal(done.status, "COMPLETED");
  assert.equal(most, 1);
});

test("a secret reaches only the execution that names it, and is hidden in reads", async () => {
  await call("PUT", `/projects/${project}/secrets/DEPLOY`, { value: "s3cret-value" });
  const e = await submit([{ name: "With", agent: command('[ "${#DEPLOY}" = 12 ] && echo had it') }], { secrets: ["DEPLOY"] });
  const f = await submit([{ name: "Without", agent: command('[ -z "$DEPLOY" ] && echo had none') }]);
  assert.deepEqual(await logs((await settled(call, e.id)).branches[0].id), ["had it"]);
  assert.deepEqual(await logs((await settled(call, f.id)).branches[0].id), ["had none"]);
  for (const path of [`/projects/${project}`, `/projects/${project}/secrets`, `/executions/${e.id}`, "/events", "/audit-events"]) assert.ok(!JSON.stringify((await call("GET", path)).body).includes("s3cret-value"), path);
  assert.ok((await call("POST", "/executions", { project_id: project, name: "x", source: { template_id: template }, branches: [{ name: "x", agent: command("true") }], secrets: ["MISSING"] })).status >= 400);
});

test("machines start with no way out unless a policy opens one", async () => {
  const pol = (await call("POST", "/network-policies", { project_id: project, name: "Mirror", mode: "allowlist", rules: [{ action: "allow", to: "203.0.113.0/24", protocol: "tcp", ports: [443] }] })).body;
  const env = (await call("POST", "/environments", { project_id: project, name: "Net", template_id: template })).body;
  const ready = await until("the environment", async () => { const x = (await call("GET", `/environments/${env.id}`)).body; return x.status === "READY" && x; });
  assert.equal(sim.things.get(ready.machine_ref)!.egress!.mode, "none");
  assert.equal((await call("PUT", `/environments/${env.id}/network-policy`, { network_policy_id: pol.id })).status, 200);
  assert.equal(sim.things.get(ready.machine_ref)!.egress!.mode, "allowlist");
  // Stop, start, checkpoint and fork the same machine.
  await call("POST", `/environments/${env.id}/stop`, {});
  await until("stopped", async () => (await call("GET", `/environments/${env.id}`)).body.status === "STOPPED");
  assert.equal((await call("POST", `/environments/${env.id}/exec`, { command: "true" })).status, 409);
  await call("POST", `/environments/${env.id}/start`, {});
  await until("started", async () => (await call("GET", `/environments/${env.id}`)).body.status === "READY");
  await call("POST", `/environments/${env.id}/exec`, { command: "echo mine > /workspace/env.txt" });
  const fork = await call("POST", "/forks", { project_id: project, name: "Three", source: { environment_id: env.id }, count: 3 });
  assert.equal(fork.status, 202);
  const set = await until("the forks", async () => { const x = (await call("GET", `/forks/${fork.body.id}`)).body; return x.environments.length === 3 && x.environments.every((m: { status: string }) => m.status === "READY") && x; });
  const [one, two] = set.environments;
  await call("POST", `/environments/${one.id}/exec`, { command: "echo changed > /workspace/env.txt" });
  assert.equal((await call("POST", `/environments/${two.id}/exec`, { command: "cat /workspace/env.txt" })).body.stdout, "mine\n");
  for (const m of [env, ...set.environments]) await call("DELETE", `/environments/${m.id}`);
  await until("removal", async () => sim.of("machine").filter((m) => m.opKey.startsWith("env_") && m.phase === "running").length === 0);
});

test("the reconciler removes orphans of its own, leaves others alone, and reports what vanished", async () => {
  const org = (await call("GET", "/me")).body.organization.id;
  const net = async (opKey: string, orgId: string) => sim.ensureNetwork({ opKey, orgId, name: "x" });
  const orphan = await net(`brn_${"0".repeat(25)}.1.net`, org);
  const foreign = await net(`brn_${"0".repeat(25)}.1.net-b`, "org_someone_else");
  const byHand = await net("made-by-hand", org);
  const found = await compare(org);
  assert.deepEqual(found.orphans.map((o) => o.ref), [orphan]);
  assert.ok(sim.things.has(foreign) && sim.things.has(byHand));
  const env = (await call("POST", "/environments", { project_id: project, name: "Vanishes", template_id: template })).body;
  const ready = await until("the environment", async () => { const x = (await call("GET", `/environments/${env.id}`)).body; return x.status === "READY" && x; });
  sim.things.delete(ready.machine_ref);
  await reconcile();
  const lost = (await call("GET", `/environments/${env.id}`)).body;
  assert.equal(lost.status, "FAILED");
  assert.match(lost.error, /no longer on the cluster/);
});

test("work whose job was lost gets a new one", async () => {
  const e = await submit([{ name: "Orphaned", agent: command("true") }]);
  await db()`delete from jobs where subject_id in (select id from execution_branches where execution_id = ${e.id})`;
  await reconcile();
  assert.equal((await settled(call, e.id)).status, "COMPLETED");
});

test("while the cluster is away the site says so, and work goes on when it returns", async () => {
  sim.away = true;
  const e = await submit([{ name: "Waits", agent: command("true") }]);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal((await call("GET", `/executions/${e.id}`)).body.branches[0].outcome, null);
  sim.away = false;
  assert.equal((await settled(call, e.id, 30_000)).status, "COMPLETED");
});
