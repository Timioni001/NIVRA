/** The adapter over the real client and Virtax's own fake control plane, which answers on the wire. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { control } from "virtax/testing";
import { VirtaxAdapter } from "../src/virtax/adapter.ts";
import { InfraError } from "../src/virtax/errors.ts";

const commands: string[][] = [];
const cluster = await control({ exec: (e) => { commands.push([...e.command]); return e.command.includes("fail") ? { errors: "no\n", code: 4 } : { output: `hello ${e.env.WHO ?? ""}\n`, code: 0 }; } });
const v = new VirtaxAdapter({ endpoint: "127.0.0.1", apiKey: "test-key" });
after(async () => { await v.close(); await cluster.close(); });
const own = (part: string, orgId = "org_a") => ({ opKey: `brn_x.1.${part}`, orgId, name: part });
const shut = { mode: "none" as const, rules: [] };

test("a machine from an image, and every step finds its own earlier result", async () => {
  const net = await v.ensureNetwork(own("net"));
  assert.equal(await v.ensureNetwork(own("net")), net);
  const disk = await v.ensureImageDisk(own("disk"), "docker.io/library/busybox:1.37");
  assert.equal(await v.ensureImageDisk(own("disk"), "docker.io/library/busybox:1.37"), disk);
  await v.waitDisk(disk, 5000);
  const spec = { bootDisk: disk, network: net, cpus: 1, memoryMb: 256, egress: shut };
  const m = await v.ensureMachine(own("vm"), spec);
  assert.equal((await v.ensureMachine(own("vm"), spec)).ref, m.ref, "a repeated create makes no second machine");
  const up = await v.waitMachine(m.ref, "running", 5000);
  assert.equal(up.memoryMb, 256);
  assert.equal(up.bootDisk, disk);
  assert.deepEqual(await v.exec(m.ref, ["say"], { env: { WHO: "you" } }), { code: 0, stdout: "hello you\n", stderr: "" });
  assert.equal((await v.exec(m.ref, ["fail"])).code, 4);
  await v.writeFile(m.ref, "/a.txt", "abcdef");
  assert.equal(Buffer.from(await v.readFile(m.ref, "/a.txt")).toString(), "abcdef");
});

test("a fork is a new machine from a point and a copy of its frozen disk, and removal is safe to repeat", async () => {
  const [parent] = (await v.listOwned("org_a")).filter((r) => r.kind === "machine");
  const point = await v.ensurePoint(own("point"), parent!.ref);
  const p = await v.waitPoint(point, 5000);
  assert.ok(p.bootDisk);
  const net = await v.ensureNetwork(own("net2")), disk = await v.ensureDiskCopy(own("disk2"), p.bootDisk!);
  const fork = await v.waitMachine((await v.ensureFork(own("vm2"), { point, bootDisk: disk, network: net, egress: shut })).ref, "running", 5000);
  assert.notEqual(fork.ref, parent!.ref);
  assert.equal(fork.bootDisk, disk);
  assert.equal((await v.listOwned("org_b")).length, 0, "another organization owns none of it");
  for (const kind of ["machine", "point", "disk", "network"] as const) for (const r of (await v.listOwned("org_a")).filter((x) => x.kind === kind)) { await v.remove(kind, r.ref); await v.remove(kind, r.ref); }
  assert.deepEqual(await v.listOwned("org_a"), []);
  assert.equal(await v.machine(fork.ref), undefined);
});

test("errors keep the cluster's reason and say whether waiting can help", async () => {
  await assert.rejects(v.exec("mch_00000000000000000000", ["x"]), (e: InfraError) => e instanceof InfraError && e.kind === "missing" && !e.transient);
  assert.equal(new InfraError("unavailable", "x", "x").transient, true);
  assert.equal(new InfraError("exhausted", "x", "x").transient, true);
  assert.equal(new InfraError("forbidden", "x", "x").transient, false);
});
