/**
 * Against a real Virtax cluster: npm run test:virtax with VIRTAX_API, VIRTAX_API_KEY and, if your cluster can't reach
 * Docker Hub, NIVRA_TEST_IMAGE. It makes one machine and two forks, and removes everything it made.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { VirtaxAdapter } from "../../src/virtax/adapter.ts";

const { VIRTAX_API: endpoint, VIRTAX_API_KEY: apiKey, NIVRA_TEST_IMAGE: image = "docker.io/library/busybox:1.37" } = process.env;
if (!endpoint || !apiKey) throw new Error("Set VIRTAX_API and VIRTAX_API_KEY to a cluster these tests may use.");
const run = `t${Date.now().toString(36)}`;
const orgId = `nivra-test-${run}`;
const v = new VirtaxAdapter({ endpoint, apiKey });
const own = (part: string) => ({ opKey: `${run}.1.${part}`, orgId, name: `nivra test ${part}` });
const shut = { mode: "none" as const, rules: [] };
const sh = async (ref: string, command: string) => { const r = await v.exec(ref, ["/bin/sh", "-c", command], { timeoutS: 60 }); assert.equal(r.code, 0, r.stderr); return r.stdout.trim(); };
const took = async <T>(what: string, p: Promise<T>) => { const t = performance.now(); const r = await p; console.log(`# ${what}: ${((performance.now() - t) / 1000).toFixed(2)} s`); return r; };
const clean = async () => { for (const kind of ["machine", "point", "disk", "network"] as const) for (const r of (await v.listOwned(orgId)).filter((x) => x.kind === kind)) await v.remove(kind, r.ref); };
let parent: string, point: string, frozen: string, forks: string[];

before(async () => {
  const net = await v.ensureNetwork(own("net"));
  const disk = await v.ensureImageDisk(own("disk"), image);
  await took("disk from the image", v.waitDisk(disk, 300_000));
  parent = (await v.ensureMachine(own("vm"), { bootDisk: disk, network: net, cpus: 1, memoryMb: 256, egress: shut })).ref;
  await took("boot", v.waitMachine(parent, "running", 300_000));
});
after(async () => { try { await clean(); assert.deepEqual(await v.listOwned(orgId), [], "nothing is left on the cluster"); } finally { await v.close(); } });

test("prepare a machine and capture the point", async () => {
  await sh(parent, "mkdir -p /workspace && echo base > /workspace/f && (setsid sh -c 'i=0; while :; do i=$((i+1)); echo $i > /tmp/count; sleep 1; done' </dev/null >/dev/null 2>&1 &) ; sleep 2; echo ok");
  point = await v.ensurePoint(own("point"), parent);
  const p = await took("capture", v.waitPoint(point, 120_000));
  assert.ok(p.bootDisk);
  frozen = p.bootDisk!;
});

test("fork it twice at the same time, with memory, processes and files", async () => {
  forks = await Promise.all(["a", "b"].map(async (n) => {
    const [net, disk] = await Promise.all([v.ensureNetwork(own(`net-${n}`)), v.ensureDiskCopy(own(`disk-${n}`), frozen)]);
    await v.waitDisk(disk, 60_000);
    const f = await v.ensureFork(own(`vm-${n}`), { point, bootDisk: disk, network: net, egress: shut });
    return (await took(`fork ${n}`, v.waitMachine(f.ref, "running", 120_000))).ref;
  }));
  assert.equal(new Set([parent, ...forks]).size, 3);
  for (const f of forks) {
    assert.equal(await sh(f, "cat /workspace/f"), "base");
    const [x, y] = (await sh(f, "cat /tmp/count; sleep 3; cat /tmp/count")).split("\n").map(Number);
    assert.ok(x! >= 1 && y! > x!, "the process that was running goes on in the fork");
  }
});

test("what one fork writes, no other machine sees", async () => {
  await Promise.all(forks.map((f, i) => sh(f, `echo fork-${i} > /workspace/f`)));
  assert.deepEqual(await Promise.all([parent, ...forks].map((m) => sh(m, "cat /workspace/f"))), ["base", "fork-0", "fork-1"]);
  assert.equal(Buffer.from(await v.readFile(forks[1]!, "/workspace/f")).toString(), "fork-1\n");
  assert.equal(Buffer.from(await v.readFile(forks[1]!, "/workspace/f", { offset: 2, length: 3 })).toString(), "rk-", "logs are read from an offset");
});

test("a point outlives the machine it came from", async () => {
  await v.remove("machine", parent);
  const [net, disk] = [await v.ensureNetwork(own("net-c")), await v.ensureDiskCopy(own("disk-c"), frozen)];
  await v.waitDisk(disk, 60_000);
  const c = await v.waitMachine((await v.ensureFork(own("vm-c"), { point, bootDisk: disk, network: net, egress: shut })).ref, "running", 120_000);
  assert.equal(await sh(c.ref, "cat /workspace/f"), "base");
});
