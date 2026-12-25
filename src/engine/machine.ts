import type { EgressPolicy, MachineInfo, VirtaxAdapter } from "../virtax/adapter.ts";
import { Permanent, opKey, record, timed, type OwnerType } from "./context.ts";

const MINUTES = 60_000;
const wait = Number(process.env.NIVRA_READY_TIMEOUT_MS ?? 10 * MINUTES);

export interface Spec {
  orgId: string; projectId: string; owner: { type: OwnerType; id: string }; attempt: number; name: string; egress: EgressPolicy;
  from: { image: string; cpus: number; memoryMb: number } | { point: string; bootDisk: string };
}

/**
 * Brings one machine up on its own network: from an image, or from a point and a copy of the disk frozen with it.
 * Each step finds its own earlier result, so running this again after a crash goes on where it stopped.
 */
export async function bringUp(virtax: VirtaxAdapter, s: Spec, timings: Record<string, number>): Promise<MachineInfo> {
  const own = (part: string) => ({ opKey: opKey(s.owner.id, s.attempt, part), orgId: s.orgId, name: s.name });
  const keep = (kind: "network" | "disk" | "machine", ref: string, part: string) => record(s.orgId, s.projectId, s.owner, kind, ref, own(part).opKey);

  const network = await timed(timings, "network_ms", () => virtax.ensureNetwork(own("net")));
  await keep("network", network, "net");

  const from = s.from;
  const disk = await timed(timings, "disk_ms", async () => {
    const ref = "image" in from ? await virtax.ensureImageDisk(own("disk"), from.image) : await virtax.ensureDiskCopy(own("disk"), from.bootDisk);
    await keep("disk", ref, "disk");
    await virtax.waitDisk(ref, wait);
    return ref;
  });

  return timed(timings, "machine_ms", async () => {
    const m = "image" in from
      ? await virtax.ensureMachine(own("vm"), { bootDisk: disk, network, cpus: from.cpus, memoryMb: from.memoryMb, egress: s.egress })
      : await virtax.ensureFork(own("vm"), { point: from.point, bootDisk: disk, network, egress: s.egress });
    await keep("machine", m.ref, "vm");
    return virtax.waitMachine(m.ref, "running", wait);
  });
}

/** A fork wakes up with its parent's memory and disk, so anything that must be unique is made anew. */
export async function giveIdentity(virtax: VirtaxAdapter, machine: string, hostname: string): Promise<void> {
  const r = await virtax.exec(machine, ["/bin/sh", "-c", 'tr -d - < /proc/sys/kernel/random/uuid > /etc/machine-id && { hostname "$1" 2>/dev/null || true; }', "sh", hostname], { timeoutS: 60 });
  if (r.code !== 0) throw new Permanent(`The fork's identity could not be renewed: ${r.stderr.slice(0, 300)}`);
}
