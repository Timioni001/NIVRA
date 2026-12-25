"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Columns3, RotateCcw } from "lucide-react";
import type { ExecutionDetail } from "@nivra/sdk";
import { nivra, useAct, useCan, useOne } from "@/lib/api";
import { ms } from "@/lib/format";
import { Lineage } from "../execution/lineage";
import { Logs } from "../execution/logs";
import { Artifacts, Compare, Details, Result } from "../execution/panels";
import { Patch, patchOf, useArtifacts } from "../execution/patch";
import { Card, Failure, PageHead, PageLoading, Time, useNow } from "../ui/basics";
import { Confirm } from "../ui/dialog";
import { Status } from "../ui/status";
import { Timeline } from "./events";

const TABS = [["result", "Result"], ["logs", "Logs"], ["patch", "Patch"], ["files", "Files"], ["details", "Details"]] as const;
type Tab = (typeof TABS)[number][0];

const moving = (e: ExecutionDetail) => e.branches.some((b) => b.status !== "CLEANED");

export function ExecutionScreen({ id }: { id: string }) {
  const router = useRouter();
  const path = usePathname();
  const query = useSearchParams();
  const can = useCan("developer");
  const q = useOne(["executions", id], () => nivra.executions.get(id), moving);
  const e = q.data;
  const live = Boolean(e?.branches.some((b) => !b.outcome));
  const now = useNow(live);
  const files = useArtifacts(id, live);
  const rerun = useAct(() => nivra.executions.rerun(id), { done: "Started again from the same point", then: (r) => router.push(`/app/executions/${r.id}`) });
  const cancelBranch = useAct((branch: string) => nivra.branches.cancel(branch), { done: "Cancelling the branch" });

  if (!e) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/executions", label: "All executions" }} /> : <PageLoading />;

  const go = (set: Record<string, string | null>) => {
    const next = new URLSearchParams(query);
    for (const [k, v] of Object.entries(set)) if (v === null) next.delete(k); else next.set(k, v);
    router.push(`${path}?${next}`, { scroll: false });
  };
  const comparing = query.get("view") === "compare";
  const b = e.branches.find((x) => x.label === query.get("branch")) ?? e.branches[0]!;
  const tab: Tab = TABS.find(([t]) => t === query.get("tab"))?.[0] ?? (b.outcome ? "result" : "logs");
  const mine = files.data?.filter((a) => a.branch_id === b.id) ?? [];

  return (
    <>
      <PageHead title={e.name} back={{ href: "/app/executions", label: "Executions" }}
        right={<>
          {e.branches.length > 1 && <button type="button" className="pill-line" aria-pressed={comparing} onClick={() => go({ view: comparing ? null : "compare" })}><Columns3 className="size-4" aria-hidden />{comparing ? "Back to branches" : "Compare branches"}</button>}
          {can && live && <Confirm trigger={<button type="button" className="pill-line">Cancel</button>} title="Cancel this execution?" action="Cancel every branch" run={() => nivra.executions.cancel(id)} done="Cancelling every branch">Each branch stops, its output so far is kept, and its machine is removed.</Confirm>}
          {can && !live && <button type="button" className="pill-ink" disabled={rerun.isPending} onClick={() => rerun.mutate(undefined)}><RotateCcw className="size-4" aria-hidden />Run again</button>}
        </>}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2"><Status value={e.status} /><span>From {e.source_label}</span><span className="text-ink-3">Submitted <Time at={e.created_at} />{e.created_by ? ` by ${e.created_by}` : ""}</span>
          {e.finished_at && <span className="text-ink-3">Took {ms(new Date(e.finished_at).getTime() - new Date(e.created_at).getTime())}</span>}</span>
      </PageHead>

      <Lineage e={e} now={now} selected={comparing ? undefined : b.label} pick={(label) => go({ branch: label, view: null })} />

      <div className="mt-6">
        {comparing ? <Compare e={e} artifacts={files.data} open={(label, t) => go({ branch: label, tab: t, view: null })} /> : (
          <Card title={<span>Branch {b.label}: {b.name}</span>} right={can && !b.outcome ? <button type="button" className="pill-line" disabled={b.cancel_requested || cancelBranch.isPending} onClick={() => cancelBranch.mutate(b.id)}>{b.cancel_requested ? "Cancelling" : `Cancel branch ${b.label}`}</button> : undefined}>
            <div className="-mx-5 mb-5 overflow-x-auto border-b border-line px-5">
              <div role="tablist" aria-label={`Branch ${b.label}`} className="flex gap-1">
                {TABS.map(([t, label], i) => <button key={t} id={`tab-${t}`} role="tab" aria-selected={t === tab} aria-controls="panel" tabIndex={t === tab ? 0 : -1} onClick={() => go({ tab: t })}
                  onKeyDown={(k) => { const step = k.key === "ArrowRight" ? 1 : k.key === "ArrowLeft" ? -1 : 0; if (step) { const to = TABS[(i + step + TABS.length) % TABS.length]![0]; go({ tab: to }); document.getElementById(`tab-${to}`)?.focus(); } }}
                  className={`-mb-px min-h-11 whitespace-nowrap border-b-2 px-3 text-sm transition-colors ${t === tab ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>{label}{t === "files" && mine.length ? ` (${mine.length})` : ""}</button>)}
              </div>
            </div>
            <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
              {tab === "result" && <Result b={b} />}
              {tab === "logs" && <Logs key={b.id} branch={b} />}
              {tab === "patch" && <Patch artifact={patchOf(files.data, b)} ended={Boolean(b.outcome)} />}
              {tab === "files" && <Artifacts items={mine} />}
              {tab === "details" && <Details b={b} e={e} />}
            </div>
          </Card>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="What happened"><Timeline events={e.events} /></Card>
        <Card title="Reproduce it">
          <p className="text-[15px] leading-relaxed text-ink-2">Running again starts every branch from the same point, with the same memory, disk and settings. Anything outside the machine, such as a network service, the clock or a model&apos;s answers, can still differ.</p>
          {(e.parent_execution_id || e.children.length > 0) && <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
            {e.parent_execution_id && <li><Link className="flex min-h-11 items-center justify-between gap-4 hover:underline" href={`/app/executions/${e.parent_execution_id}`}><span>First run: {e.parent_execution_name}</span></Link></li>}
            {e.children.map((c) => <li key={c.id}><Link className="flex min-h-11 items-center justify-between gap-4 hover:underline" href={`/app/executions/${c.id}`}><span>Run again, <Time at={c.created_at} /></span><Status value={c.status} /></Link></li>)}
          </ul>}
        </Card>
      </div>
    </>
  );
}
