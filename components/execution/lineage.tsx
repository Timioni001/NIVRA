"use client";

import Link from "next/link";
import type { Branch, ExecutionDetail } from "@nivra/sdk";
import { ms } from "@/lib/format";
import { phases, type Phase } from "@/lib/timeline";
import { Art } from "../art";
import { Status, shown } from "../ui/status";

const ROW = 92;
const FILL: Record<Phase["key"], string> = {
  queue: "bg-[repeating-linear-gradient(90deg,var(--color-line-2)_0_3px,transparent_3px_6px)]", fork: "bg-sev-0", run: "bg-ink", collect: "bg-sev-1", checkpoint: "bg-surface border border-ink",
};
const LEGEND: [Phase["key"], string][] = [["queue", "Waiting"], ["fork", "Fork"], ["run", "Run"], ["collect", "Collect"], ["checkpoint", "Checkpoint"]];

function Bar({ all, total }: { all: Phase[]; total: number }) {
  return (
    <div className="flex h-3 w-full items-stretch" role="img" aria-label={all.map((p) => `${p.label} ${ms(p.length)}`).join(", ") || "Not started"}>
      {all.map((p, i) => {
        const gap = p.start - (i ? all[i - 1]!.start + all[i - 1]!.length : 0);
        return <span key={p.key} title={`${p.label}: ${ms(p.length)}`} className={`min-w-1 rounded-[3px] ${FILL[p.key]} ${p.live ? "animate-pulse motion-reduce:animate-none" : ""}`} style={{ width: `calc(${(p.length / total) * 100}% - 2px)`, marginLeft: gap > 0 ? `calc(${(gap / total) * 100}% + 2px)` : i ? 2 : 0 }} />;
      })}
    </div>
  );
}

function Lane({ b, selected, pick, all, total }: { b: Branch; selected: boolean; pick: () => void; all: Phase[]; total: number }) {
  return (
    <button type="button" onClick={pick} aria-pressed={selected} style={{ minHeight: ROW - 12 }}
      className={`grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3 text-left transition-colors lg:grid-cols-[auto_minmax(160px,0.8fr)_minmax(200px,1.4fr)_132px] ${selected ? "border-ink bg-surface-2" : "border-line bg-surface hover:border-line-2"}`}>
      <span className="w-7 text-center font-display text-3xl font-semibold tracking-tight">{b.label}</span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium">{b.name}</span>
        <span className="block truncate text-[13px] text-ink-3">{b.result?.tests ? `${b.result.tests.passed} of ${b.result.tests.total} tests pass` : b.error ?? (b.attempt > 1 ? `Attempt ${b.attempt} of ${b.max_attempts}` : b.machine_ref ? "On its own machine" : "Waiting for its machine")}</span>
      </span>
      <span className="col-span-3 row-start-2 min-w-0 lg:col-span-1 lg:row-start-auto"><Bar all={all} total={total} /></span>
      <span className="justify-self-end"><Status value={shown(b)} /></span>
    </button>
  );
}

/** One point on the left, a machine per branch on the right, and what each spent its time on, all on one scale. */
export function Lineage({ e, now, selected, pick }: { e: ExecutionDetail; now: number; selected: string | undefined; pick: (label: string) => void }) {
  const lanes = e.branches.map((b) => ({ b, all: phases(b, e.created_at, now) }));
  const total = Math.max(1000, ...lanes.flatMap((l) => l.all.map((p) => p.start + p.length)));
  const height = lanes.length * ROW;
  const middle = height / 2;
  const source = (
    <div className="flex w-full items-center gap-4 lg:block">
      <Art kind="halftone" className="size-16 shrink-0 rounded-[18px] lg:size-24 lg:rounded-[22px]" />
      <div className="min-w-0 lg:mt-3">
        {e.checkpoint_id ? <Link href={`/app/checkpoints/${e.checkpoint_id}`} className="block truncate text-[15px] font-medium underline-offset-4 hover:underline">{e.checkpoint_name ?? e.source_label}</Link> : <span className="block truncate text-[15px] font-medium">{e.source_label}</span>}
        <p className="mt-0.5 text-[13px] leading-snug text-ink-3">{e.checkpoint_timings?.capture_ms ? `Captured in ${ms(e.checkpoint_timings.capture_ms)}` : e.checkpoint_status === "CAPTURING" ? "Being captured now" : "The point every branch starts from"}</p>
      </div>
    </div>
  );
  return (
    <section aria-label="Branches" className="card p-4 md:p-6">
      <div className="grid items-center gap-y-4 lg:grid-cols-[132px_96px_1fr]">
        {source}
        <svg viewBox={`0 0 96 ${height}`} width="96" height={height} className="hidden lg:block" aria-hidden fill="none">
          {lanes.map(({ b }, i) => {
            const y = i * ROW + ROW / 2;
            const on = b.label === selected;
            return <path key={b.id} d={`M0 ${middle} C 56 ${middle}, 34 ${y}, 96 ${y}`} stroke={on ? "var(--color-ink)" : "var(--color-line-2)"} strokeWidth={on ? 2 : 1.5} strokeDasharray={b.machine_ref || b.outcome ? undefined : "3 5"} />;
          })}
        </svg>
        <ul className="grid gap-3 border-l border-line-2 pl-3 lg:block lg:space-y-3 lg:border-0 lg:py-1.5 lg:pl-0">
          {lanes.map(({ b, all }) => <li key={b.id}><Lane b={b} all={all} total={total} selected={b.label === selected} pick={() => pick(b.label)} /></li>)}
        </ul>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] text-ink-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5">{LEGEND.map(([k, label]) => <li key={k} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-4 rounded-[3px] ${FILL[k]}`} aria-hidden />{label}</li>)}</ul>
        <span>Full width is {ms(total)}, measured from submission</span>
      </div>
    </section>
  );
}
