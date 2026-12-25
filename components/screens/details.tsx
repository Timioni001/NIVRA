"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { GitFork, Play, SquareTerminal, Trash2 } from "lucide-react";
import { nivra, useCan, useOne } from "@/lib/api";
import { memory, ms, timingName } from "@/lib/format";
import { Card, Code, Facts, Failure, Id, PageHead, PageLoading, Problem, Time } from "../ui/basics";
import { Confirm } from "../ui/dialog";
import { Status } from "../ui/status";
import { Timeline } from "./events";
import { ORIGIN } from "./lists";

const Remove = ({ title, action, run, back, children }: { title: string; action: string; run: () => Promise<unknown>; back: string; children: ReactNode }) => {
  const router = useRouter();
  return <Confirm trigger={<button type="button" className="pill-quiet"><Trash2 className="size-4" aria-hidden />Delete</button>} title={title} action={action} run={run} done="Deleted" then={() => router.push(back)}>{children}</Confirm>;
};
const Use = ({ id, param }: { id: string; param: "template" | "checkpoint" }) => <>
  <Link href={`/app/executions/new?source=${id}`} className="pill-ink"><Play className="size-4" aria-hidden />Start an execution</Link>
  <Link href={`/app/environments/new?${param}=${id}`} className="pill-line"><SquareTerminal className="size-4" aria-hidden />{param === "checkpoint" ? "Restore it" : "Open a machine"}</Link>
  <Link href={`/app/forks/new?source=${id}`} className="pill-line"><GitFork className="size-4" aria-hidden />Fork it</Link>
</>;

export function TemplateScreen({ id }: { id: string }) {
  const can = useCan("developer");
  const q = useOne(["templates", id], () => nivra.templates.get(id), (t) => ["BUILDING", "CAPTURING"].includes(t.versions[0]?.status ?? ""));
  const t = q.data;
  if (!t) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/templates", label: "All templates" }} /> : <PageLoading />;
  const v = t.versions[0]!;
  const output = t.events.find((e) => typeof e.data.output === "string" && e.data.output);
  return (
    <>
      <PageHead title={t.name} back={{ href: "/app/templates", label: "Templates" }} right={can && <>{t.versions.some((x) => x.status === "READY") && <Use id={id} param="template" />}<Remove title={`Delete ${t.name}?`} action="Delete template" run={() => nivra.templates.remove(id)} back="/app/templates">Every version and its point go. Machines already forked from it keep running.</Remove></>}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2"><Status value={v.status} /><span>Version {v.version}</span>{t.description && <span className="text-ink-3">{t.description}</span>}</span>
      </PageHead>
      {v.error && <Problem>{v.error}</Problem>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {v.setup.length > 0 && <Code title="Setup" text={v.setup.join("\n")} />}
          {output && <Code title="Latest setup output" text={String(output.data.output)} />}
          <Card title="What happened"><Timeline events={t.events} /></Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title={`Version ${v.version}`}><Facts rows={[["Id", <Id key="i" value={t.id} />], ["Image", <span key="im" className="break-all font-mono text-xs">{v.base_image}</span>], ["Size", `${v.cpus} CPU, ${memory(v.memory_mb)}`], ["Folder", <code key="w" className="font-mono text-xs">{v.workdir}</code>],
            ...Object.entries({ ...v.build_timings, ...v.timings }).map(([k, x]): [string, string] => [timingName(k), ms(x)]), ["Checkpoint", v.checkpoint_id ? <Link key="c" href={`/app/checkpoints/${v.checkpoint_id}`} className="underline underline-offset-4">Open it</Link> : "None yet"]]} /></Card>
          {t.versions.length > 1 && <Card title="All versions"><ul className="divide-y divide-line text-sm">{t.versions.map((x) => <li key={x.id} className="flex min-h-11 items-center justify-between gap-4"><span>Version {x.version}, <Time at={x.created_at} /></span><Status value={x.status} /></li>)}</ul></Card>}
        </div>
      </div>
    </>
  );
}

export function CheckpointScreen({ id }: { id: string }) {
  const can = useCan("developer");
  const q = useOne(["checkpoints", id], () => nivra.checkpoints.get(id), (c) => c.status === "CAPTURING" || c.status === "DELETING");
  const c = q.data;
  if (!c) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/checkpoints", label: "All checkpoints" }} /> : <PageLoading />;
  const link = (href: string, text: ReactNode) => <Link href={href} className="underline underline-offset-4">{text}</Link>;
  const from = c.execution_id ? link(`/app/executions/${c.execution_id}?branch=${c.branch_label}`, `Branch ${c.branch_label}`) : c.template_id && c.origin === "template" ? link(`/app/templates/${c.template_id}`, `${c.template_name} v${c.template_version}`) : c.environment_id ? link(`/app/environments/${c.environment_id}`, c.environment_name) : ORIGIN[c.origin];
  return (
    <>
      <PageHead title={c.name} back={{ href: "/app/checkpoints", label: "Checkpoints" }} right={can && c.status !== "DELETED" && <>{c.status === "READY" && <Use id={id} param="checkpoint" />}<Remove title={`Delete ${c.name}?`} action="Delete checkpoint" run={() => nivra.checkpoints.remove(id)} back="/app/checkpoints">You can&apos;t return to this moment afterwards. Machines already made from it keep running.</Remove></>}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2"><Status value={c.status} /><span>Taken from {from}</span><span className="text-ink-3"><Time at={c.created_at} /></span></span>
      </PageHead>
      {c.error && <Problem>{c.error}</Problem>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="What reproduces it"><Facts rows={[["Id", <Id key="i" value={c.id} />], ["Virtax point", c.point_ref ? <Id key="p" value={c.point_ref} /> : "None yet"], ["Source machine", c.machine_ref ? <Id key="m" value={c.machine_ref} /> : "None"], ["Parent", c.parent_id ? link(`/app/checkpoints/${c.parent_id}`, c.parent_name) : "None, it is the first"],
          ["Template", c.template_id ? link(`/app/templates/${c.template_id}`, `${c.template_name} v${c.template_version}`) : "None"], ["Image", <span key="im" className="break-all font-mono text-xs">{c.metadata.image ?? "Not recorded"}</span>], ["Git commit", c.metadata.git_commit ? <code key="g" className="font-mono text-xs">{c.metadata.git_commit}</code> : "The folder isn't a git repository"], ["Size", `${c.cpus} CPU, ${memory(c.memory_mb)}`], ["Capture took", ms(c.timings.capture_ms)]]} />
          <p className="mt-4 text-[13px] leading-relaxed text-ink-3">Memory, disk, processes and settings come back exactly. Time moves on, open connections to other machines are gone, and services outside the machine are as they are today.</p></Card>
        <div className="min-w-0 space-y-6">
          <Card title="Used by">{c.executions.length + c.environments.length ? <ul className="divide-y divide-line text-sm">{c.executions.map((x) => <li key={x.id}><Link href={`/app/executions/${x.id}`} className="flex min-h-11 items-center justify-between gap-4 hover:underline"><span className="truncate">{x.name}</span><Status value={x.status} /></Link></li>)}{c.environments.map((x) => <li key={x.id}><Link href={`/app/environments/${x.id}`} className="flex min-h-11 items-center justify-between gap-4 hover:underline"><span className="truncate">{x.name}</span><Status value={x.status} /></Link></li>)}</ul> : <p className="text-sm text-ink-3">Nothing has started from it yet.</p>}</Card>
          <Card title="What happened"><Timeline events={c.events} /></Card>
        </div>
      </div>
    </>
  );
}
