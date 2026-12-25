"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { Artifact, Checkpoint, Environment, Execution, ForkGroup, Template } from "@nivra/sdk";
import { nivra, useCan, useList } from "@/lib/api";
import { bytes, memory, ms } from "@/lib/format";
import { ProjectFilter, useProjectFilter } from "../project";
import type { ArtKind } from "../art";
import { Empty, PageHead, Time } from "../ui/basics";
import { Status } from "../ui/status";
import { ListView, type Column } from "../ui/table";

const PAGE = 25;
const New = ({ href, children }: { href: string; children: ReactNode }) => (useCan("developer") ? <Link href={href} className="pill-ink"><Plus className="size-4" aria-hidden />{children}</Link> : null);
const Head = ({ title, art, children, action }: { title: string; art: ArtKind; children: ReactNode; action?: ReactNode }) => <PageHead title={title} art={art} right={<><ProjectFilter />{action}</>}>{children}</PageHead>;
const age = <T extends { created_at: string }>(head = "Created"): Column<T> => ({ head, cell: (x) => <Time at={x.created_at} />, className: "whitespace-nowrap" });
const project = <T extends { project_name: string }>(): Column<T> => ({ head: "Project", cell: (x) => x.project_name, className: "hidden xl:table-cell" });

export const ORIGIN: Record<Checkpoint["origin"], string> = { environment: "Environment", branch: "Branch", template: "Template", fork: "Fork" };
export const executionColumns: Column<Execution>[] = [
  { head: "Name", cell: (e) => e.name }, { head: "Status", phone: "side", cell: (e) => <Status value={e.status} /> },
  { head: "Branches", cell: (e) => <span className="inline-flex gap-1" role="img" aria-label={`${e.branches.filter((b) => b.outcome === "COMPLETED").length} of ${e.branches.length} completed`}>{e.branches.map((b) => <span key={b.id} title={`${b.label}: ${b.name}`} className={`grid size-6 place-items-center rounded-md font-mono text-[11px] ${b.outcome === "COMPLETED" ? "bg-ok-bg text-ok" : b.outcome === "FAILED" ? "bg-err-bg text-err" : b.outcome === "TIMED_OUT" ? "bg-warn-bg text-warn" : "bg-surface-3 text-ink-2"}`}>{b.label}</span>)}</span> },
  { head: "From", cell: (e) => e.source_label }, project(), age("Submitted"),
];
const environmentColumns: Column<Environment>[] = [
  { head: "Name", cell: (e) => e.name }, { head: "Status", phone: "side", cell: (e) => <Status value={e.status} label={e.status === "PROVISIONING" ? "Starting" : undefined} /> },
  { head: "Size", cell: (e) => `${e.cpus} CPU, ${memory(e.memory_mb)}`, className: "whitespace-nowrap" }, { head: "Image", phone: "hide", cell: (e) => <span className="block max-w-72 truncate font-mono text-xs">{e.image.replace(/^docker\.io\/library\//, "")}</span> }, project(), age(),
];

export function Executions() {
  const p = useProjectFilter();
  const list = useList(["executions", "list", p], (cursor) => nivra.executions.list({ limit: PAGE, cursor, project_id: p }), (e) => e.branches.some((b) => !b.outcome));
  return <><Head title="Executions" art="dawn" action={<New href="/app/executions/new">Start an execution</New>}>One task, several machines, results side by side.</Head>
    <ListView list={list} columns={executionColumns} href={(e) => `/app/executions/${e.id}`} label="Executions" empty={<Empty title="No executions yet" art="dawn" action={<New href="/app/executions/new">Start an execution</New>}>Give one task to several branches, and compare what each one did.</Empty>} /></>;
}
export function Environments() {
  const p = useProjectFilter();
  const list = useList(["environments", "list", p], (cursor) => nivra.environments.list({ limit: PAGE, cursor, project_id: p }), (e) => !["READY", "STOPPED", "FAILED"].includes(e.status));
  return <><Head title="Environments" art="halftone" action={<New href="/app/environments/new">Create an environment</New>}>Linux machines that stay up while you work in them.</Head>
    <ListView list={list} columns={environmentColumns} href={(e) => `/app/environments/${e.id}`} label="Environments" empty={<Empty title="No environments yet" art="halftone" action={<New href="/app/environments/new">Create an environment</New>}>Start a machine from an image, or from a template that is already set up.</Empty>} /></>;
}
export function Templates() {
  const p = useProjectFilter();
  const list = useList(["templates", "list", p], (cursor) => nivra.templates.list({ limit: PAGE, cursor, project_id: p }), (t) => t.status === "BUILDING" || t.status === "CAPTURING");
  const columns: Column<Template>[] = [{ head: "Name", cell: (t) => t.name }, { head: "Status", phone: "side", cell: (t) => <Status value={t.status} /> }, { head: "Version", cell: (t) => t.version }, { head: "Size", cell: (t) => `${t.cpus} CPU, ${memory(t.memory_mb)}`, className: "whitespace-nowrap" }, { head: "Image", phone: "hide", cell: (t) => <span className="block max-w-72 truncate font-mono text-xs">{t.base_image.replace(/^docker\.io\/library\//, "")}</span> }, project(), age()];
  return <><Head title="Templates" art="ascii" action={<New href="/app/templates/new">Build a template</New>}>Machines set up once and captured, ready to fork.</Head>
    <ListView list={list} columns={columns} href={(t) => `/app/templates/${t.id}`} label="Templates" empty={<Empty title="No templates yet" action={<New href="/app/templates/new">Build a template</New>}>Install what your work needs once. Every fork then starts after that, with memory and disk as you left them.</Empty>} /></>;
}
export function Forks() {
  const p = useProjectFilter();
  const list = useList(["forks", "list", p], (cursor) => nivra.forks.list({ limit: PAGE, cursor, project_id: p }), (f) => f.environments.some((e) => e.status === "CREATED" || e.status === "PROVISIONING"));
  const columns: Column<ForkGroup>[] = [{ head: "Name", cell: (f) => f.name }, { head: "Machines", phone: "side", cell: (f) => { const up = f.environments.filter((e) => e.status === "READY").length; return `${up} of ${f.environments.length} ready`; } }, { head: "From", cell: (f) => f.checkpoint_name ?? "A removed checkpoint" }, project(), age("Forked")];
  return <><Head title="Forks" art="dawn" action={<New href="/app/forks/new">Fork machines</New>}>Sets of machines that began as the same one.</Head>
    <ListView list={list} columns={columns} href={(f) => `/app/forks/${f.id}`} label="Forks" empty={<Empty title="No forks yet" art="dawn" action={<New href="/app/forks/new">Fork machines</New>}>Make several copies of a running machine and use each one for something different.</Empty>} /></>;
}
export function Checkpoints() {
  const p = useProjectFilter();
  const list = useList(["checkpoints", "list", p], (cursor) => nivra.checkpoints.list({ limit: PAGE, cursor, project_id: p }), (c) => c.status === "CAPTURING" || c.status === "DELETING");
  const columns: Column<Checkpoint>[] = [{ head: "Name", cell: (c) => c.name }, { head: "Status", phone: "side", cell: (c) => <Status value={c.status} /> }, { head: "Taken from", cell: (c) => ORIGIN[c.origin] }, { head: "Capture took", cell: (c) => ms(c.timings.capture_ms), className: "whitespace-nowrap" }, project(), age("Taken")];
  return <><Head title="Checkpoints" art="halftone">Memory and disk at one instant. Open one, or fork it, whenever you need to be back there.</Head>
    <ListView list={list} columns={columns} href={(c) => `/app/checkpoints/${c.id}`} label="Checkpoints" empty={<Empty title="No checkpoints yet" art="halftone" action={<Link href="/app/environments" className="pill-ink">Open environments</Link>}>Take one from a running environment. Executions leave them too, when you ask them to.</Empty>} /></>;
}
const KIND: Record<Artifact["kind"], string> = { patch: "Patch", report: "Report", log: "Log", file: "File", metadata: "Run record" };
export function ArtifactList() {
  const p = useProjectFilter();
  const list = useList(["artifacts", "list", p], (cursor) => nivra.artifacts.list({ limit: PAGE, cursor, project_id: p }));
  const columns: Column<Artifact>[] = [{ head: "File", cell: (a) => <span className="font-mono text-[13px]">{a.path}</span> }, { head: "Kind", phone: "side", cell: (a) => KIND[a.kind] }, { head: "Size", cell: (a) => bytes(a.size), className: "whitespace-nowrap" }, { head: "Execution", cell: (a) => `${a.execution_name}, branch ${a.branch_label}` }, project(), age("Collected")];
  return <><Head title="Artifacts" art="ascii">Every patch, report and file your branches left behind.</Head>
    <ListView list={list} columns={columns} href={(a) => `/app/executions/${a.execution_id}?branch=${a.branch_label}&tab=${a.kind === "patch" ? "patch" : "files"}`} label="Artifacts" empty={<Empty title="No artifacts yet" action={<New href="/app/executions/new">Start an execution</New>}>Patches are collected by themselves. Anything a branch writes to the folder in NIVRA_ARTIFACTS is kept too.</Empty>} /></>;
}
