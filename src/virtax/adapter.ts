/**
 * The only file that talks to Virtax. Everything above it works with the plain types below.
 *
 * Every resource NIVRA makes carries two labels: `nivra-op`, a key that is unique to the operation, and
 * `nivra-org`. A create first looks for a resource with its own key, so a retry after a crash or an
 * unknown outcome finds the machine that was made instead of making a second one.
 */
import type { Client, Disk, Egress, Machine, Matching, OciPoint, Process } from "virtax";
import { InfraError, normalize } from "./errors.ts";

// The virtax package generates code from strings when it loads, which some
// runtimes (Cloudflare Workers) forbid. Load it lazily, only when a cluster
// operation is actually attempted, so importing this file never crashes a
// read-only request. Every method below reaches the cluster through use(),
// which loads the package first.
type VirtaxModule = typeof import("virtax");
let MiB!: VirtaxModule["MiB"];
let connect!: VirtaxModule["connect"];
let ids!: VirtaxModule["id"];
let loaded = false;

async function loadVirtax(): Promise<void> {
  if (loaded) return;
  const vx = await import("virtax");
  MiB = vx.MiB;
  connect = vx.connect;
  ids = vx.id;
  loaded = true;
}

export interface EgressRule { action: "allow" | "deny"; to: string; protocol?: "tcp" | "udp" | "icmp"; ports?: number[] }
export interface EgressPolicy { mode: "none" | "allowlist" | "open"; rules: EgressRule[] }
export interface Owner { opKey: string; orgId: string; name: string }
export interface MachineInfo { ref: string; name: string; phase: string; wanted: string; waiting?: string; calledOff?: string; worker: string; cpus: number; memoryMb: number; ip?: string; bootDisk?: string; networks: string[]; disks: string[]; bytes?: { diskRead: number; diskWritten: number; netReceived: number; netSent: number } }
export interface PointInfo { ref: string; ready: boolean; failed?: string; machine: string; bootDisk?: string; disks: string[] }
export interface ClusterInfo { build: string; workers: number; machines: number; cpus: number; memory: number; memoryUsed: number; pool: number; poolUsed: number }
export type ResourceKind = "machine" | "disk" | "network" | "point";
export interface Labelled { kind: ResourceKind; ref: string; opKey: string }
export interface ExecResult { code: number; stdout: string; stderr: string }
export interface Spawned { stdout: AsyncIterable<Uint8Array>; stderr: AsyncIterable<Uint8Array>; exit: Promise<{ code: number } | { signal: string } | { taken: true }>; kill(): Promise<void>; close(): Promise<void> }

const OP = "nivra-op";
const ORG = "nivra-org";
const NET = "main";

export interface AdapterOptions { endpoint: string; apiKey: string; callTimeoutMs?: number }

/** NIVRA's policy in Virtax's terms. Virtax lets out what no rule matches, so an allowlist always ends in a deny. */
export function toEgress(policy: EgressPolicy): Egress {
  if (policy.mode === "open") return true;
  if (policy.mode === "none" || policy.rules.length === 0) return false;
  return [...policy.rules, { action: "deny" as const, to: "0.0.0.0/0" }, { action: "deny" as const, to: "::/0" }];
}

export class VirtaxAdapter {
  private client: Promise<Client> | undefined;
  private readonly options: AdapterOptions;
  private readonly callTimeout: number;

  constructor(options: AdapterOptions) {
    this.options = options;
    this.callTimeout = options.callTimeoutMs ?? Number(process.env.NIVRA_VIRTAX_CALL_TIMEOUT_MS ?? 60_000);
  }

  private async use(): Promise<Client> {
    await loadVirtax();
    this.client ??= connect({ endpoint: this.options.endpoint, apiKey: this.options.apiKey });
    try {
      return await this.client;
    } catch (error) {
      this.client = undefined;
      throw error;
    }
  }

  async close(): Promise<void> {
    const client = await this.client?.catch(() => undefined);
    this.client = undefined;
    await client?.close();
  }

  /** One read or an operation that is safe to repeat: bounded, normalized, and tried again while the cluster is away. */
  private async call<T>(doing: string, run: (client: Client) => Promise<T>, tries = 3): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await within(this.callTimeout, run(await this.use()));
      } catch (error) {
        const e = normalize(error, doing);
        if (!(e.kind === "unavailable" || e.kind === "timeout") || attempt >= tries) throw e;
        await sleep(250 * 2 ** attempt);
      }
    }
  }

  /** A create is never blindly repeated. It is looked up by its key first, and again when its outcome is unknown. */
  private async createOnce<T extends { id: string }>(doing: string, find: (client: Client) => Promise<T[]>, make: (client: Client) => Promise<T>): Promise<T> {
    const [had] = await this.call(`look for an earlier attempt to ${doing}`, find);
    if (had) return had;
    try {
      return await within(this.callTimeout, make(await this.use()));
    } catch (error) {
      const e = normalize(error, doing);
      if (e.kind === "outcome-unknown" || e.kind === "timeout" || e.kind === "unavailable") {
        const [made] = await this.call(`check whether it did ${doing}`, find);
        if (made) return made;
      }
      throw e;
    }
  }

  // ---- cluster

  async info(): Promise<ClusterInfo> {
    return this.call("answer", async (c) => {
      const [version, t] = await Promise.all([c.cluster.version(), c.cluster.totals()]);
      return { build: version.build, workers: t.workers, machines: t.machines, cpus: t.cpus, memory: t.memory, memoryUsed: t.memoryUsed, pool: t.pool, poolUsed: t.poolUsed };
    }, 1);
  }

  // ---- networks

  async ensureNetwork(owner: Owner): Promise<string> {
    const net = await this.createOnce("create a network", (c) => c.network.list(match(owner.opKey)), (c) => c.network.create(described(owner)));
    return net.id;
  }

  // ---- disks

  /** Makes a boot disk from an OCI image. The disk is usable once `waitDisk` returns. */
  async ensureImageDisk(owner: Owner, image: string): Promise<string> {
    const disk = await this.createOnce("make a disk from the image", (c) => c.disk.list(match(owner.opKey)), (c) => c.disk.fromImage(image, described(owner)));
    return disk.id;
  }

  /** A point's own disks are frozen. A fork boots from a copy-on-write copy of the frozen boot disk. */
  async ensureDiskCopy(owner: Owner, source: string): Promise<string> {
    const disk = await this.createOnce("copy the boot disk", (c) => c.disk.list(match(owner.opKey)), (c) => c.disk.copy(ids.disk(source), described(owner)));
    return disk.id;
  }

  async waitDisk(ref: string, timeoutMs: number): Promise<void> {
    await this.poll<Disk>("get the disk ready", timeoutMs, (c) => c.disk.get(ids.disk(ref)), (d) => d.ready, (d) => d.waiting);
  }

  // ---- machines

  async ensureMachine(owner: Owner, spec: { bootDisk: string; network: string; cpus: number; memoryMb: number; egress: EgressPolicy }): Promise<MachineInfo> {
    const machine = await this.createOnce<Machine>("create a machine", (c) => c.machine.list(match(owner.opKey)), async (c) =>
      c.machine.create({
        ...described(owner),
        from: await c.image.oci(ids.disk(spec.bootDisk)),
        cpus: spec.cpus,
        memory: MiB(spec.memoryMb),
        // The machine only has to stay up; work arrives through exec.
        command: ["/bin/sh", "-c", "trap 'exit 0' TERM INT; while :; do sleep 3600 & wait $!; done"],
        args: [],
        user: "root",
        devices: [c.machine.device.net({ name: NET, network: ids.network(spec.network), egress: toEgress(spec.egress) })],
      }));
    return machineInfo(machine);
  }

  /** Starts a machine from a point and a copy of its boot disk. Processors and memory are the point's and cannot be changed here. */
  async ensureFork(owner: Owner, spec: { point: string; bootDisk: string; network: string; egress: EgressPolicy }): Promise<MachineInfo> {
    const machine = await this.createOnce<Machine>("start a machine from the point", (c) => c.machine.list(match(owner.opKey)), async (c) => {
      const point = await c.point.get(ids.point(spec.point));
      if (point.kind !== "oci") throw new InfraError("invalid", "not-oci", "Only points of OCI machines can be forked");
      return c.machine.create({
        ...described(owner),
        from: await c.image.point(point as OciPoint, { disk: ids.disk(spec.bootDisk) }),
        devices: [c.machine.device.net({ name: NET, network: ids.network(spec.network), egress: toEgress(spec.egress) })],
      });
    });
    return machineInfo(machine);
  }

  async machine(ref: string): Promise<MachineInfo | undefined> {
    return this.optional(this.call("read the machine", async (c) => machineInfo(await c.machine.get(ids.machine(ref)))));
  }

  async waitMachine(ref: string, phase: "running" | "stopped", timeoutMs: number): Promise<MachineInfo> {
    const m = await this.poll<Machine>(`bring the machine to ${phase}`, timeoutMs, (c) => c.machine.get(ids.machine(ref)), (now) => {
      if (now.calledOff && now.phase !== phase) throw new InfraError("conflict", "called-off", `Virtax called off the ${now.calledOff.doing} of the machine: ${now.calledOff.why}`);
      return now.phase === phase;
    }, (now) => now.waiting);
    return machineInfo(m);
  }

  async start(ref: string): Promise<void> {
    await this.call("start the machine", (c) => c.machine.start(ids.machine(ref)));
  }

  async stop(ref: string, graceSeconds = 10): Promise<void> {
    await this.call("stop the machine", (c) => c.machine.stop(ids.machine(ref), { grace: graceSeconds }));
  }

  async setEgress(ref: string, policy: EgressPolicy): Promise<void> {
    await this.call("change the machine's egress rules", (c) => c.machine.setEgress(ids.machine(ref), NET, toEgress(policy)));
  }

  // ---- points

  /** Asks for a point: memory, processors, devices and disks at one instant. It is not usable until `waitPoint` returns. */
  async ensurePoint(owner: Owner, machine: string): Promise<string> {
    const point = await this.createOnce("capture a point", (c) => c.point.list(match(owner.opKey)), (c) => c.machine.capture(ids.machine(machine), described(owner)));
    return point.id;
  }

  async point(ref: string): Promise<PointInfo | undefined> {
    return this.optional(this.call("read the point", async (c) => {
      const p = await c.point.get(ids.point(ref));
      return { ref: p.id, ready: p.ready, failed: p.failed, machine: p.of, bootDisk: p.disks["boot"], disks: Object.values(p.disks) };
    }));
  }

  async waitPoint(ref: string, timeoutMs: number): Promise<PointInfo> {
    const p = await this.poll<Awaited<ReturnType<Client["point"]["get"]>>>("keep the point", timeoutMs, (c) => c.point.get(ids.point(ref)), (now) => {
      if (now.failed) throw new InfraError("conflict", "point-failed", `The point can never become ready: ${now.failed}`);
      return now.ready;
    });
    return { ref: p.id, ready: true, machine: p.of, bootDisk: p.disks["boot"], disks: Object.values(p.disks) };
  }

  // ---- inside a machine

  async exec(ref: string, command: string[], options: { cwd?: string; env?: Record<string, string>; timeoutS?: number; input?: string } = {}): Promise<ExecResult> {
    const seconds = options.timeoutS ?? 60;
    try {
      const c = await this.use();
      // `timeout` ends the command inside the machine. The outer bound covers a worker that stops answering.
      const r = await within(seconds * 1000 + this.callTimeout, c.machine.exec(ids.machine(ref), command, { cwd: options.cwd, env: options.env, timeout: seconds, input: options.input }));
      return { code: r.code, stdout: text(r.output), stderr: text(r.errors) };
    } catch (error) {
      throw normalize(error, "run a command in the machine");
    }
  }

  async spawn(ref: string, command: string[], options: { env?: Record<string, string> } = {}): Promise<Spawned> {
    try {
      const c = await this.use();
      const p: Process = await within(this.callTimeout, c.machine.spawn(ids.machine(ref), command, { env: options.env }));
      return { stdout: p.output, stderr: p.errors, exit: p.exit, kill: () => p.signal("TERM"), close: () => p.close() };
    } catch (error) {
      throw normalize(error, "start a command in the machine");
    }
  }

  async writeFile(ref: string, path: string, data: string | Uint8Array, mode = 0o644): Promise<void> {
    await this.call(`write ${path}`, (c) => c.machine.fs.write(ids.machine(ref), path, data, { mode, user: "root" }));
  }

  async readFile(ref: string, path: string, options: { offset?: number; length?: number } = {}): Promise<Uint8Array> {
    return this.call(`read ${path}`, (c) => c.machine.fs.read(ids.machine(ref), path, { ...options, user: "root" }));
  }

  async listFiles(ref: string, path: string): Promise<{ name: string; type: string; size: number }[]> {
    return this.call(`list ${path}`, async (c) => (await c.machine.fs.list(ids.machine(ref), path, { user: "root" })).map((e) => ({ name: e.name, type: e.type, size: e.size })));
  }

  // ---- removal: every step is fine when the thing is already gone

  async remove(kind: ResourceKind, ref: string): Promise<void> {
    try {
      if (kind === "machine") {
        const now = await this.machine(ref);
        if (!now) return;
        if (now.phase !== "stopped" && now.phase !== "hibernated") {
          await this.call("stop the machine", (c) => c.machine.stop(ids.machine(ref), { force: true }));
          await this.poll<Machine>("stop the machine", 120_000, (c) => c.machine.get(ids.machine(ref)), (m) => m.phase === "stopped");
        }
        await this.call("remove the machine", (c) => c.machine.remove(ids.machine(ref)));
      } else if (kind === "disk") {
        // A worker may need a moment to let go of a disk whose machine was just removed.
        await this.whileBusy(["disk-not-let-go", "disk-in-use", "disk-held-by-point", "disk-not-whole"], () => this.call("remove the disk", (c) => c.disk.remove(ids.disk(ref))));
      } else if (kind === "network") {
        await this.whileBusy(["network-in-use"], () => this.call("remove the network", (c) => c.network.remove(ids.network(ref))));
      } else {
        await this.call("remove the point", (c) => c.point.remove(ids.point(ref)));
      }
    } catch (error) {
      const e = normalize(error, `remove the ${kind}`);
      if (e.kind !== "missing") throw e;
    }
  }

  private async whileBusy(codes: string[], run: () => Promise<void>): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof InfraError) || !codes.includes(error.code) || attempt >= 8) throw error;
        await sleep(400 * (attempt + 1));
      }
    }
  }

  /** Everything on the cluster that NIVRA made for one organization. */
  async listOwned(orgId: string): Promise<Labelled[]> {
    return this.call("list the resources", async (c) => {
      const by = { labels: { [ORG]: orgId } };
      const [machines, disks, networks, points] = await Promise.all([c.machine.list(by), c.disk.list(by), c.network.list(by), c.point.list(by)]);
      const as = (kind: ResourceKind) => (t: { id: string; labels?: Readonly<Record<string, string>> }): Labelled => ({ kind, ref: t.id, opKey: t.labels?.[OP] ?? "" });
      return [...machines.map(as("machine")), ...points.map(as("point")), ...disks.map(as("disk")), ...networks.map(as("network"))];
    });
  }

  // ---- helpers

  private async optional<T>(p: Promise<T>): Promise<T | undefined> {
    try {
      return await p;
    } catch (error) {
      if (error instanceof InfraError && error.kind === "missing") return undefined;
      throw error;
    }
  }

  private async poll<T>(doing: string, timeoutMs: number, read: (c: Client) => Promise<T>, done: (now: T) => boolean, waiting?: (now: T) => string | undefined): Promise<T> {
    const until = Date.now() + timeoutMs;
    let why: string | undefined;
    for (let wait = 40; ; wait = Math.min(wait * 1.5, 1000)) {
      const now = await this.call(doing, read);
      if (done(now)) return now;
      why = waiting?.(now);
      if (Date.now() > until) throw new InfraError("timeout", "timed-out", `Virtax did not ${doing} within ${Math.round(timeoutMs / 1000)} s${why ? `: ${why}` : ""}`);
      await sleep(wait);
    }
  }
}

const match = (opKey: string): Matching => ({ labels: { [OP]: opKey } });
const described = (o: Owner) => ({ name: o.name.slice(0, 60), labels: { [OP]: o.opKey, [ORG]: o.orgId } });
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function within<T>(ms: number, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new InfraError("timeout", "timed-out", `Virtax did not answer within ${Math.round(ms / 1000)} s`)), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

function machineInfo(m: Machine): MachineInfo {
  const nets = m.devices.filter((d) => d.kind === "net");
  const blocks = m.devices.filter((d) => d.kind === "block");
  const sum = (values: (number | undefined)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);
  const counted = nets.some((n) => n.traffic) || blocks.some((b) => b.io);
  return {
    ref: m.id, name: m.name ?? "", phase: m.phase, wanted: m.wanted, waiting: m.waiting, calledOff: m.calledOff?.why, worker: m.on, cpus: m.cpus, memoryMb: Math.round(m.memory / MiB(1)),
    ip: nets[0]?.ip, bootDisk: blocks.find((b) => b.boot)?.disk, networks: nets.map((n) => n.network), disks: blocks.map((b) => b.disk),
    bytes: counted ? { diskRead: sum(blocks.map((b) => b.io?.read)), diskWritten: sum(blocks.map((b) => b.io?.written)), netReceived: sum(nets.map((n) => n.traffic?.received)), netSent: sum(nets.map((n) => n.traffic?.sent)) } : undefined,
  };
}
