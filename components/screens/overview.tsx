"use client";

import Link from "next/link";
import { useQuery } from "@/lib/query";
import { ArrowRight, Play } from "lucide-react";
import { nivra, useCan } from "@/lib/api";
import { count, memory, seconds } from "@/lib/format";
import { Art } from "../art";
import { Card, Failure, PageHead, PageLoading, Stat } from "../ui/basics";
import { Table } from "../ui/table";
import { DailyBars } from "./usage";
import { Timeline } from "./events";
import { executionColumns } from "./lists";

/** What to do next, for an organization that has not run anything yet. */
function FirstSteps({ virtax, project, template }: { virtax: boolean; project: boolean; template: boolean }) {
  const steps = [
    { done: virtax, title: "Connect Virtax", text: "Give NIVRA the address and an API key of the cluster your machines run on.", href: "/app/settings", go: "Open Settings" },
    { done: project, title: "Create a project", text: "It holds your environments, templates and executions.", href: "/app/projects?new=1", go: "Create a project" },
    { done: template, title: "Build a template", text: "Set a machine up once. The sample app is one click away.", href: "/app/templates/new", go: "Build a template" },
    { done: false, title: "Start an execution", text: "Give one task to several branches and compare what they did.", href: "/app/executions/new", go: "Start an execution" },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <section className="card mb-6 overflow-hidden lg:grid lg:grid-cols-[1fr_300px]">
      <ol className="divide-y divide-line">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
            <span className={`grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs ${s.done ? "bg-ok-bg text-ok" : i === next ? "bg-ink text-bg" : "border border-line-2 text-ink-3"}`}>{i + 1}</span>
            <span className="min-w-0 flex-1 basis-52"><span className="block text-[15px] font-medium">{s.title}{s.done && <span className="font-normal text-ok"> (done)</span>}</span><span className="block text-sm text-ink-2">{s.text}</span></span>
            {i === next && <Link href={s.href} className="pill-ink">{s.go}</Link>}
          </li>
        ))}
      </ol>
      <Art kind="dawn" className="hidden lg:block" />
    </section>
  );
}

export function Overview() {
  const can = useCan("developer");
  const q = useQuery({ queryKey: ["overview"], queryFn: () => nivra.overview(), refetchInterval: (s) => (s.state.data?.counts.branches_active ? 3000 : 10_000) });
  const o = q.data;
  if (!o) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <PageLoading />;
  const { usage: u, counts: c } = o;
  const connected = o.virtax.status === "connected";
  return (
    <>
      <PageHead title="Overview" art="dawn" right={can && c.templates > 0 && <Link href="/app/executions/new" className="pill-ink"><Play className="size-4" aria-hidden />Start an execution</Link>}>
        {connected && o.virtax.cluster ? `Connected to a Virtax cluster with ${count(o.virtax.cluster.workers, "worker")}, ${count(o.virtax.cluster.cpus, "CPU")} and ${memory(o.virtax.cluster.memory / 1048576)} of memory.` : "Machines can't be made until Virtax is connected."}
      </PageHead>
      {!connected && o.virtax.source !== "none" && <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-err-bg px-5 py-4 text-sm text-err"><span>{o.virtax.detail ?? "Virtax can't be reached."} Work that was under way continues once it is back.</span><Link href="/app/settings" className="font-medium underline underline-offset-4">Check the connection</Link></div>}
      {o.workers === 0 && <div role="alert" className="mb-6 rounded-2xl bg-warn-bg px-5 py-4 text-sm text-warn">No NIVRA worker is running, so queued work waits. Start one with <code className="font-mono">npm run worker</code>.</div>}
      {c.executions === 0 && <FirstSteps virtax={connected} project={c.projects > 0} template={c.templates > 0} />}
      <div className="card mb-6 grid grid-cols-2 gap-6 p-5 md:grid-cols-4">
        <Stat label="Machines running" value={u.now.machines} sub={`${u.now.cpus} of ${u.quotas.max_cpus} CPUs in use`} />
        <Stat label="Branches at work" value={c.branches_active} sub={count(c.executions, "execution")} />
        <Stat label="Environments ready" value={c.environments_ready} sub={count(c.projects, "project")} />
        <Stat label="Checkpoints" value={c.checkpoints} sub={count(c.templates, "template")} />
      </div>
      <Card title="Latest executions" flush className="mb-6" right={<Link href="/app/executions" className="pill-quiet -my-2">All executions<ArrowRight className="size-4" aria-hidden /></Link>}>
        {o.executions.length ? <Table items={o.executions} columns={executionColumns} href={(e) => `/app/executions/${e.id}`} label="Latest executions" /> : <p className="px-5 pb-6 text-[15px] text-ink-2">Executions show up here as soon as you start one.</p>}
      </Card>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="What happened"><Timeline events={o.events} /></Card>
        <Card title="Machine time, last 14 days" right={<span className="text-sm text-ink-3">{seconds(u.totals.machine_seconds)} in all</span>}><DailyBars daily={u.daily} /></Card>
      </div>
    </>
  );
}
