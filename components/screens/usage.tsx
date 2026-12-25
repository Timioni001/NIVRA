"use client";

import { useState } from "react";
import { useQuery } from "@/lib/query";
import type { Usage } from "@nivra/sdk";
import { nivra } from "@/lib/api";
import { count, memory, seconds } from "@/lib/format";
import { Card, Failure, PageHead, PageLoading, Stat } from "../ui/basics";
import { Seg } from "../ui/form";
import { Table } from "../ui/table";

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Machine seconds per day. Hover, or tab to a bar, to read it; the figures are also in a table for screen readers. */
export function DailyBars({ daily }: { daily: Usage["daily"] }) {
  const [on, setOn] = useState<number>();
  const top = Math.max(...daily.map((d) => d.machine_seconds), 1);
  const peak = daily.findIndex((d) => d.machine_seconds === top);
  const at = on ?? (peak >= 0 ? peak : daily.length - 1);
  const d = daily[at]!;
  return (
    <figure>
      <p className="mb-4 h-10 text-sm" aria-hidden><span className="block font-medium">{seconds(d.machine_seconds)}</span><span className="text-ink-3">{day(d.day)}, {count(d.machines, "machine")}</span></p>
      <div className="flex h-40 items-end gap-0.5 border-b border-line-2" onPointerLeave={() => setOn(undefined)} aria-hidden>
        {daily.map((x, i) => <div key={x.day} className="flex h-full flex-1 items-end justify-center" onPointerEnter={() => setOn(i)}><span className={`w-full max-w-6 rounded-t-[4px] ${i === at ? "bg-ink" : "bg-sev-0"}`} style={{ height: x.machine_seconds ? `max(2px, ${(x.machine_seconds / top) * 100}%)` : 0 }} /></div>)}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-3" aria-hidden><span>{day(daily[0]!.day)}</span><span>{day(daily.at(-1)!.day)}</span></div>
      <table className="sr-only"><caption>Machine time per day</caption><thead><tr><th scope="col">Day</th><th scope="col">Machine time</th><th scope="col">Machines</th></tr></thead><tbody>{daily.map((x) => <tr key={x.day}><th scope="row">{day(x.day)}</th><td>{seconds(x.machine_seconds)}</td><td>{x.machines}</td></tr>)}</tbody></table>
    </figure>
  );
}

function Meter({ label, value, max, show }: { label: string; value: number; max: number; show: (n: number) => string }) {
  return (
    <div>
      <div className="mb-2 flex justify-between gap-4 text-sm"><span>{label}</span><span className="text-ink-2">{show(value)} of {show(max)}</span></div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${show(value)} of ${show(max)}`} className="h-2 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
    </div>
  );
}

export function UsageScreen() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const q = useQuery({ queryKey: ["usage", days], queryFn: () => nivra.usage(Number(days)), refetchInterval: 15_000, placeholderData: (p) => p });
  const u = q.data;
  if (!u) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <PageLoading />;
  const t = u.totals;
  return (
    <>
      <PageHead title="Usage" art="halftone" right={<Seg label="Period" value={days} onChange={setDays} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"]]} />}>What your machines used, counted from when each started to when it was removed.</PageHead>
      <div className="card mb-6 grid grid-cols-2 gap-6 p-5 lg:grid-cols-4">
        <Stat label="Machine time" value={seconds(t.machine_seconds)} sub={count(t.machines, "machine")} /><Stat label="CPU time reserved" value={seconds(t.cpu_seconds_reserved)} sub="CPUs multiplied by time" />
        <Stat label="CPU time used" value={seconds(t.cpu_seconds_used)} sub="Measured in finished branches" /><Stat label="Memory reserved" value={`${(t.memory_gb_seconds / 3600).toFixed(2)} GB hours`} sub="Memory multiplied by time" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Machine time per day"><DailyBars daily={u.daily} /></Card>
        <Card title="In use now"><div className="space-y-6"><Meter label="Machines" value={u.now.machines} max={u.quotas.max_machines} show={String} /><Meter label="CPUs" value={u.now.cpus} max={u.quotas.max_cpus} show={String} /><Meter label="Memory" value={u.now.memory_mb} max={u.quotas.max_memory_mb} show={memory} /></div><p className="mt-5 text-[13px] text-ink-3">Work over a limit waits in the queue. Owners can change the limits in Settings.</p></Card>
      </div>
      <Card title="By project" flush className="mt-6">{u.projects.length ? <Table items={u.projects} label="Usage by project" href={(p) => `/app/projects/${p.id}`} columns={[{ head: "Project", cell: (p) => p.name }, { head: "Machine time", phone: "side", cell: (p) => seconds(p.machine_seconds) }, { head: "Machines", cell: (p) => p.machines }, { head: "CPU used", cell: (p) => seconds(p.cpu_seconds_used) }]} /> : <p className="px-5 pb-6 text-[15px] text-ink-2">No machine ran in this period.</p>}</Card>
    </>
  );
}
