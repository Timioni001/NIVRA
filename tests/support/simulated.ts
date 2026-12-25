/**
 * A stand-in for a Virtax cluster, for tests of the engine around it. A "machine" is a folder, a "fork" is a copy of the
 * folder, and commands run as local processes. It proves nothing about Virtax: tests/real does that on a real cluster.
 */
import { spawn as start, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, open, readFile, readdir, rm, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { VirtaxAdapter, type ClusterInfo, type EgressPolicy, type ExecResult, type Labelled, type MachineInfo, type Owner, type PointInfo, type ResourceKind, type Spawned } from "../../src/virtax/adapter.ts";
import { InfraError } from "../../src/virtax/errors.ts";

interface Thing { kind: ResourceKind; ref: string; opKey: string; orgId: string; dir?: string; phase?: "running" | "stopped"; egress?: EgressPolicy; disk?: string; cpus?: number; memoryMb?: number; image?: string }
type Method = "ensureNetwork" | "ensureImageDisk" | "ensureDiskCopy" | "ensureMachine" | "ensureFork" | "ensurePoint" | "exec" | "spawn" | "remove" | "listOwned";

export class SimulatedVirtax extends VirtaxAdapter {
  readonly things = new Map<string, Thing>();
  readonly calls: string[] = [];
  /** Errors to throw, in order, the next times a method is called. */
  readonly failures: Partial<Record<Method, InfraError[]>> = {};
  away = false;
  private root = "";
  private n = 0;

  constructor() { super({ endpoint: "simulated", apiKey: "simulated" }); }

  of(kind: ResourceKind): Thing[] { return [...this.things.values()].filter((t) => t.kind === kind); }
  dir(ref: string): string { return this.things.get(ref)!.dir!; }

  private step(method: Method): void {
    this.calls.push(method);
    if (this.away) throw new InfraError("unavailable", "unavailable", "Virtax could not answer: the cluster is away");
    const error = this.failures[method]?.shift();
    if (error) throw error;
  }
  private async make(kind: ResourceKind, o: Owner, more: Partial<Thing>, from?: string): Promise<string> {
    const had = [...this.things.values()].find((t) => t.kind === kind && t.opKey === o.opKey);
    if (had) return had.ref;
    this.root ||= await mkdtemp(path.join(tmpdir(), "nivra-sim-"));
    const ref = `${{ machine: "mch", disk: "dsk", network: "net", point: "pnt" }[kind]}_sim${++this.n}`;
    const dir = path.join(this.root, ref);
    if (kind !== "network") {
      if (from) await cp(from, dir, { recursive: true });
      await Promise.all(["workspace", "nivra", "etc", "bin"].map((d) => mkdir(path.join(dir, d), { recursive: true })));
    }
    this.things.set(ref, { kind, ref, opKey: o.opKey, orgId: o.orgId, dir, ...more });
    return ref;
  }

  override async info(): Promise<ClusterInfo> { if (this.away) this.step("listOwned"); return { build: "simulated", workers: 1, machines: this.of("machine").length, cpus: 8, memory: 2 ** 34, memoryUsed: 0, pool: 2 ** 40, poolUsed: 0 }; }
  override async ensureNetwork(o: Owner): Promise<string> { this.step("ensureNetwork"); return this.make("network", o, {}); }
  override async ensureImageDisk(o: Owner, image: string): Promise<string> { this.step("ensureImageDisk"); return this.make("disk", o, { image }); }
  override async ensureDiskCopy(o: Owner, source: string): Promise<string> { this.step("ensureDiskCopy"); return this.make("disk", o, {}, this.dir(source)); }
  override async waitDisk(): Promise<void> {}
  override async ensureMachine(o: Owner, s: { bootDisk: string; network: string; cpus: number; memoryMb: number; egress: EgressPolicy }): Promise<MachineInfo> {
    this.step("ensureMachine");
    return this.look(await this.boot(o, s.bootDisk, s.egress, s.cpus, s.memoryMb));
  }
  override async ensureFork(o: Owner, s: { point: string; bootDisk: string; network: string; egress: EgressPolicy }): Promise<MachineInfo> {
    this.step("ensureFork");
    const p = this.things.get(s.point);
    if (!p) throw new InfraError("missing", "point-not-found", "There is no such point");
    return this.look(await this.boot(o, s.bootDisk, s.egress, p.cpus!, p.memoryMb!));
  }
  private async boot(o: Owner, disk: string, egress: EgressPolicy, cpus: number, memoryMb: number): Promise<string> {
    const ref = await this.make("machine", o, { phase: "running", disk, egress, cpus, memoryMb }, this.dir(disk));
    // A machine must not rename the computer the tests run on.
    await writeFile(path.join(this.dir(ref), "bin/hostname"), `#!/bin/sh\necho "$1" > "${this.dir(ref)}/etc/hostname"\n`, { mode: 0o755 });
    return ref;
  }
  private look(ref: string): MachineInfo {
    const t = this.things.get(ref)!;
    return { ref, name: ref, phase: t.phase!, wanted: t.phase!, worker: "simulated", cpus: t.cpus!, memoryMb: t.memoryMb!, bootDisk: t.disk, networks: [], disks: [t.disk!] };
  }
  override async machine(ref: string): Promise<MachineInfo | undefined> { return this.things.has(ref) ? this.look(ref) : undefined; }
  override async waitMachine(ref: string): Promise<MachineInfo> { return this.look(ref); }
  override async start(ref: string): Promise<void> { this.things.get(ref)!.phase = "running"; }
  override async stop(ref: string): Promise<void> { await this.end(ref); this.things.get(ref)!.phase = "stopped"; }
  override async setEgress(ref: string, policy: EgressPolicy): Promise<void> { this.things.get(ref)!.egress = policy; }

  override async ensurePoint(o: Owner, machine: string): Promise<string> {
    this.step("ensurePoint");
    const m = this.things.get(machine)!;
    const ref = await this.make("point", o, { cpus: m.cpus, memoryMb: m.memoryMb }, m.dir);
    // The disk frozen with a point carries no NIVRA labels, just as on a real cluster.
    const disk = `dsk_of_${ref}`;
    if (!this.things.has(disk)) this.things.set(disk, { kind: "disk", ref: disk, opKey: "", orgId: "", dir: this.dir(ref) });
    this.things.get(ref)!.disk = disk;
    return ref;
  }
  override async point(ref: string): Promise<PointInfo | undefined> { const p = this.things.get(ref); return p && { ref, ready: true, machine: "", bootDisk: p.disk, disks: [p.disk!] }; }
  override async waitPoint(ref: string): Promise<PointInfo> { return (await this.point(ref))!; }

  private inside(ref: string): Thing {
    const m = this.things.get(ref);
    if (!m) throw new InfraError("missing", "machine-not-found", "There is no such machine");
    if (m.phase !== "running") throw new InfraError("conflict", "machine-ending", "The machine is ending");
    return m;
  }
  /** Guest paths, in this machine's folder. */
  private map(ref: string, text: string): string { return text.replaceAll(/(?<![\w.}/-])\/(workspace|nivra|etc\/machine-id)(?=[/\s"';)]|$)/g, `${this.dir(ref)}/$1`); }
  private process(ref: string, command: string[], env: Record<string, string> = {}, cwd?: string): ChildProcess {
    const dir = this.inside(ref).dir!;
    const mapped = Object.fromEntries(Object.entries(env).map(([k, v]) => [k, this.map(ref, v)]));
    return start(command[0]!, command.slice(1).map((a) => this.map(ref, a)), { cwd: cwd ? this.map(ref, cwd) : dir, env: { ...mapped, NODE_ENV: "test", PATH: `${dir}/bin:${process.env.PATH}`, SIM_MACHINE: ref } });
  }
  override async exec(ref: string, command: string[], o: { cwd?: string; env?: Record<string, string>; timeoutS?: number; input?: string } = {}): Promise<ExecResult> {
    this.step("exec");
    const p = this.process(ref, command, o.env, o.cwd);
    p.stdin!.on("error", () => {}); // The command may end without reading its input.
    p.stdin!.end(o.input ?? "");
    const out: Buffer[] = [], err: Buffer[] = [];
    p.stdout!.on("data", (d: Buffer) => out.push(d)); p.stderr!.on("data", (d: Buffer) => err.push(d));
    const timer = setTimeout(() => p.kill("SIGKILL"), (o.timeoutS ?? 60) * 1000);
    const code = await new Promise<number>((done) => p.on("close", (c, s) => done(c ?? (s ? 137 : 1))));
    clearTimeout(timer);
    return { code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() };
  }
  override async spawn(ref: string, command: string[], o: { env?: Record<string, string> } = {}): Promise<Spawned> {
    this.step("spawn");
    const p = this.process(ref, command, o.env);
    const exit = new Promise<{ code: number }>((done) => p.on("close", (c) => done({ code: c ?? 143 })));
    const close = async () => void p.kill("SIGTERM");
    return { stdout: p.stdout!, stderr: p.stderr!, exit, kill: close, close };
  }
  override async writeFile(ref: string, file: string, data: string | Uint8Array, mode = 0o644): Promise<void> {
    this.inside(ref);
    const to = this.map(ref, file);
    await mkdir(path.dirname(to), { recursive: true });
    await writeFile(to, typeof data === "string" && file.endsWith("command.sh") ? this.map(ref, data) : data);
    await chmod(to, mode);
  }
  override async readFile(ref: string, file: string, o: { offset?: number; length?: number } = {}): Promise<Uint8Array> {
    this.inside(ref);
    if (o.length === undefined) return readFile(this.map(ref, file));
    const f = await open(this.map(ref, file));
    try { const { bytesRead, buffer } = await f.read(Buffer.alloc(o.length), 0, o.length, o.offset ?? 0); return buffer.subarray(0, bytesRead); } finally { await f.close(); }
  }

  /** Ends every process of one machine, as a power cut would. */
  async end(ref: string): Promise<void> {
    for (const pid of await readdir("/proc")) {
      if (!/^\d+$/.test(pid)) continue;
      const env = await readFile(`/proc/${pid}/environ`, "utf8").catch(() => "");
      if (env.split("\0").includes(`SIM_MACHINE=${ref}`)) try { process.kill(Number(pid), "SIGKILL"); } catch { /* It ended by itself. */ }
    }
  }
  override async remove(kind: ResourceKind, ref: string): Promise<void> {
    this.step("remove");
    const t = this.things.get(ref);
    if (!t) return;
    if (kind === "machine") await this.end(ref);
    if (kind === "point") this.things.delete(t.disk!);
    this.things.delete(ref);
    if (kind !== "network") await rm(t.dir!, { recursive: true, force: true });
  }
  override async listOwned(orgId: string): Promise<Labelled[]> { this.step("listOwned"); return [...this.things.values()].filter((t) => t.orgId === orgId).map(({ kind, ref, opKey }) => ({ kind, ref, opKey })); }
  override async close(): Promise<void> {
    for (const m of this.of("machine")) await this.end(m.ref);
    if (this.root) await rm(this.root, { recursive: true, force: true });
  }
}
