"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import type { Agent, Artifact, Branch, ExecutionDetail, Metric } from "@nivra/sdk";
import { bytes, ms, number, seconds, timingName } from "@/lib/format";
import { Card, Facts, Id, Problem, Stat } from "../ui/basics";
import { Status, shown } from "../ui/status";
import { PatchSize, patchOf } from "./patch";

const EMPTY = <p className="py-8 text-[15px] text-ink-2">Results appear here when the branch finishes.</p>;

const agentName = (a: Agent): string => (a.kind === "command" ? "A shell command" : a.kind === "external" ? "Your own agent" : a.kind === "model" ? "A model you connected" : "The built-in demo engineer");

const MetricText = ({ m }: { m: Metric }) => <span className="num">{m.before !== undefined && <><span className="text-ink-3">{number(m.before)}</span><span className="px-1.5 text-ink-3" aria-label="to">→</span></>}<span className="font-medium text-ink">{number(m.after)}</span> {m.unit}</span>;

/** Before and after on one scale per metric. Lengths are the numbers the branch itself measured. */
function MetricBars({ metrics }: { metrics: Metric[] }) {
  return (
    <ul className="space-y-6">
      {metrics.map((m) => {
        const top = Math.max(m.before ?? 0, m.after) || 1;
        return (
          <li key={m.name}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm"><span className="font-medium">{m.name}</span><MetricText m={m} /></div>
            <div className="grid grid-cols-[52px_1fr] items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
              {m.before !== undefined && <><span>Before</span><span className="h-2.5 min-w-1 rounded-r-[4px] bg-sev-0" style={{ width: `${(m.before / top) * 100}%` }} /></>}
              <span>After</span><span className="h-2.5 min-w-1 rounded-r-[4px] bg-ink" style={{ width: `${(m.after / top) * 100}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Result({ b }: { b: Branch }) {
  if (!b.outcome && !b.result) return EMPTY;
  const r = b.result;
  return (
    <div>
      {b.error && <Problem>{b.error}</Problem>}
      {r?.summary && <p className="max-w-3xl whitespace-pre-wrap text-[17px] leading-relaxed">{r.summary}</p>}
      <div className="mt-6 grid grid-cols-2 gap-5 md:grid-cols-4">
        <Stat label="Tests" value={r?.tests ? `${r.tests.passed} of ${r.tests.total} pass` : "Not reported"} />
        <Stat label="Run time" value={ms(b.timings.run_ms)} />
        <Stat label="CPU time" value={seconds(b.measured?.cpu_seconds)} />
        <Stat label="Peak memory" value={b.measured?.peak_memory_mb === undefined ? "Not measured" : bytes(b.measured.peak_memory_mb * 1024 * 1024)} sub="Whole machine" />
      </div>
      {!!r?.metrics?.length && <div className="mt-8 border-t border-line pt-6"><h3 className="mb-5 font-display text-lg font-semibold tracking-tight">Measured by the branch, before and after its change</h3><MetricBars metrics={r.metrics} /></div>}
      {!r && !b.error && <p className="mt-6 text-sm text-ink-3">The command wrote no result file. To show tests and metrics here, write JSON to the path in NIVRA_RESULT.</p>}
    </div>
  );
}

export function Artifacts({ items }: { items: Artifact[] }) {
  if (!items.length) return <p className="py-8 text-[15px] text-ink-2">No files yet. Anything written to the folder in NIVRA_ARTIFACTS is collected when the branch finishes.</p>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((a) => (
        <li key={a.id} className="flex items-center gap-4 py-2.5">
          <span className="min-w-0 flex-1"><span className="block truncate font-mono text-sm">{a.path}</span><span className="text-[13px] text-ink-3">{bytes(a.size)}{a.attempt > 1 ? `, attempt ${a.attempt}` : ""}</span></span>
          <a href={`/api/v1/artifacts/${a.id}/content`} download className="pill-quiet"><Download className="size-4" aria-hidden />Download<span className="sr-only"> {a.path}</span></a>
        </li>
      ))}
    </ul>
  );
}

export function Details({ b, e }: { b: Branch; e: ExecutionDetail }) {
  const m = b.measured;
  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
      <div>
        <h3 className="mb-1 font-display text-lg font-semibold tracking-tight">Task</h3>
        {b.task && <p className="mb-2 whitespace-pre-wrap text-[15px] leading-relaxed text-ink-2">{b.task}</p>}
        {"command" in b.agent && <pre tabIndex={0} className="mb-2 overflow-x-auto rounded-xl border border-line bg-bg px-3.5 py-2.5 font-mono text-[13px]">{b.agent.command}</pre>}
        <Facts rows={[["Worked on by", agentName(b.agent)], ["Folder", <code key="w" className="font-mono text-xs">{e.config.workdir}</code>], ["Time limit", ms(b.timeout_s * 1000)], ["Attempt", `${b.attempt} of ${b.max_attempts}`], ["Exit code", b.exit_code ?? "None yet"],
          ["Checkpoint", b.checkpoint_id ? <Link key="c" className="underline underline-offset-4" href={`/app/checkpoints/${b.checkpoint_id}`}>Open the one it left</Link> : "None"], ["Machine", b.machine_ref ? <Id key="m" value={b.machine_ref} /> : "None yet"], ["Size", `${b.cpus} CPU, ${bytes(b.memory_mb * 1024 * 1024)}`]]} />
      </div>
      <div>
        <h3 className="mb-1 font-display text-lg font-semibold tracking-tight">Measured</h3>
        <Facts rows={[...Object.entries(b.timings).map(([k, v]) => [timingName(k), ms(v)] as [string, string]),
          ["CPU time used", seconds(m?.cpu_seconds)], ["Peak memory", m?.peak_memory_mb === undefined ? "Not measured" : bytes(m.peak_memory_mb * 1024 * 1024)], ["Read from disk", bytes(m?.disk_read_bytes)], ["Written to disk", bytes(m?.disk_written_bytes)], ["Received", bytes(m?.net_received_bytes)], ["Sent", bytes(m?.net_sent_bytes)]]} />
      </div>
    </div>
  );
}

/** Every branch side by side, on the things a person would choose by. */
export function Compare({ e, artifacts, open }: { e: ExecutionDetail; artifacts: Artifact[] | undefined; open: (label: string, tab: string) => void }) {
  const names = [...new Set(e.branches.flatMap((b) => b.result?.metrics?.map((m) => m.name) ?? []))];
  const rows: [string, (b: Branch) => React.ReactNode][] = [
    ["Outcome", (b) => <Status value={shown(b)} />],
    ["What it did", (b) => <span className="text-ink-2">{b.result?.summary ?? b.error ?? "No summary yet"}</span>],
    ["Tests", (b) => (b.result?.tests ? `${b.result.tests.passed} of ${b.result.tests.total} pass` : "Not reported")],
    ...names.map((n): [string, (b: Branch) => React.ReactNode] => [n, (b) => { const m = b.result?.metrics?.find((x) => x.name === n); return m ? <MetricText m={m} /> : <span className="text-ink-3">Not measured</span>; }]),
    ["Patch", (b) => (b.outcome ? <PatchSize artifact={patchOf(artifacts, b)} /> : "Not finished")],
    ["Run time", (b) => ms(b.timings.run_ms)], ["Fork time", (b) => ms(b.timings.fork_ms)], ["CPU time", (b) => seconds(b.measured?.cpu_seconds)],
  ];
  return (
    <Card title="Side by side" flush>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison of branches">
        <table className="w-full text-left text-sm" style={{ minWidth: 150 + e.branches.length * 190 }}>
          <thead><tr className="border-y border-line"><td className="w-36" />{e.branches.map((b) => <th key={b.id} scope="col" className="px-4 py-4 align-top"><span className="font-display text-2xl font-semibold">{b.label}</span><span className="block text-[13px] font-normal text-ink-2">{b.name}</span></th>)}</tr></thead>
          <tbody>
            {rows.map(([name, cell]) => <tr key={name} className="border-b border-line"><th scope="row" className="px-5 py-3.5 align-top text-[13px] font-normal text-ink-3">{name}</th>{e.branches.map((b) => <td key={b.id} className="px-4 py-3.5 align-top leading-relaxed">{cell(b)}</td>)}</tr>)}
            <tr><td />{e.branches.map((b) => <td key={b.id} className="px-2 py-3"><button type="button" className="pill-quiet" onClick={() => open(b.label, "patch")}>Read patch {b.label}</button></td>)}</tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}
