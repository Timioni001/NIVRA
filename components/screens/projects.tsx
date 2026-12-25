"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { NetworkPolicy, ProjectDetail } from "@nivra/sdk";
import { errorText, nivra, useAct, useCan, useOne } from "@/lib/api";
import { count } from "@/lib/format";
import { rule } from "@/lib/parse";
import { useProjects } from "../project";
import { Card, Empty, Failure, PageHead, PageLoading, RowsLoading, Time } from "../ui/basics";
import { Confirm, Dialog } from "../ui/dialog";
import { Area, Field, FormError, Input, Select } from "../ui/form";
import { Table } from "../ui/table";

export function Projects() {
  const router = useRouter();
  const can = useCan("developer");
  const asked = useSearchParams().get("new") === "1";
  const [open, setOpen] = useState(asked);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const q = useProjects();
  const act = useAct(() => nivra.projects.create({ name, description }), { quiet: true, done: "Project created", then: (p) => router.push(`/app/projects/${p.id}`) });
  const add = can && <button type="button" className="pill-ink" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Create a project</button>;
  return (
    <>
      <PageHead title="Projects" art="ascii" right={add}>Each one keeps its machines, secrets and network rules apart from the others.</PageHead>
      {q.error && !q.data ? <Failure error={q.error} retry={() => void q.refetch()} /> : !q.data ? <RowsLoading /> : !q.data.length ? <Empty title="No projects yet" art="dawn" action={add}>Start with one for the codebase you want agents to work on.</Empty>
        : <div className="card overflow-hidden"><Table items={q.data} label="Projects" href={(p) => `/app/projects/${p.id}`} columns={[{ head: "Name", cell: (p) => <>{p.name}{p.archived_at && <span className="ml-2 text-ink-3">Archived</span>}</> }, { head: "Description", phone: "hide", cell: (p) => <span className="block max-w-96 truncate">{p.description || "None"}</span> }, { head: "Environments", cell: (p) => p.environments }, { head: "Executions", cell: (p) => p.executions }, { head: "Last activity", cell: (p) => (p.last_activity_at ? <Time at={p.last_activity_at} /> : "None yet") }]} /></div>}
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o && asked) router.replace("/app/projects"); }} title="Create a project">
        <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
          <Field label="Name"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
          <Field label="Description" optional><Input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <FormError>{act.error && errorText(act.error)}</FormError>
          <button className="pill-ink w-full" disabled={act.isPending || act.isSuccess}>{act.isPending ? "Creating" : "Create project"}</button>
        </form>
      </Dialog>
    </>
  );
}

const MODE: Record<NetworkPolicy["mode"], string> = { none: "No way out", allowlist: "Only the addresses you list", open: "The whole internet" };

function Policies({ p, can }: { p: ProjectDetail; can: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<NetworkPolicy["mode"]>("allowlist");
  const [text, setText] = useState("");
  const lines = text.split("\n").filter((l) => l.trim());
  const bad = lines.find((l) => !rule(l));
  const act = useAct(() => nivra.projects.createNetworkPolicy({ project_id: p.id, name, mode, rules: mode === "allowlist" ? lines.map((l) => ({ action: "allow" as const, ...rule(l)! })) : [] }), { quiet: true, done: "Network policy added", then: () => { setOpen(false); setName(""); setText(""); } });
  return (
    <Card title="Network policies" right={can && <Dialog open={open} onOpenChange={setOpen} trigger={<button type="button" className="pill-line">Add a policy</button>} title="Add a network policy" description="Virtax applies it outside the machine, so nothing inside can switch it off.">
      <form onSubmit={(e) => { e.preventDefault(); if (!bad) act.mutate(undefined); }} className="space-y-5">
        <Field label="Name"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Package mirror only" /></Field>
        <Field label="Machines can reach"><Select value={mode} onChange={(e) => setMode(e.target.value as NetworkPolicy["mode"])}>{(["allowlist", "open", "none"] as const).map((m) => <option key={m} value={m}>{MODE[m]}</option>)}</Select></Field>
        {mode === "allowlist" && <Field label="Addresses" hint="One per line: address block, then protocol and ports if you want to narrow it. Names such as example.com can't be used." error={bad ? `"${bad.slice(0, 40)}" isn't an address with an optional protocol and ports.` : undefined}><Area required value={text} onChange={(e) => setText(e.target.value)} className="font-mono" spellCheck={false} placeholder={"203.0.113.0/24 tcp 443\n198.51.100.7"} /></Field>}
        <FormError>{act.error && errorText(act.error)}</FormError>
        <button className="pill-ink w-full" disabled={act.isPending}>Add policy</button>
      </form>
    </Dialog>}>
      <ul className="divide-y divide-line text-sm">
        {p.network_policies.map((x) => <li key={x.id} className="flex min-h-14 items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block font-medium">{x.name}</span><span className="block text-[13px] text-ink-3">{MODE[x.mode]}{x.rules.length ? `: ${x.rules.map((r) => [r.to, r.protocol, r.ports?.join(",")].filter(Boolean).join(" ")).join("; ")}` : ""}</span></span>
          {can && <Confirm trigger={<button type="button" aria-label={`Delete ${x.name}`} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"><X className="size-4" aria-hidden /></button>} title={`Delete ${x.name}?`} action="Delete policy" run={() => nivra.projects.removeNetworkPolicy(x.id)} done="Policy deleted">New machines can&apos;t use it any more.</Confirm>}</li>)}
        {!p.network_policies.length && <li className="py-2 text-ink-3">None. Machines in this project have no way out.</li>}
      </ul>
    </Card>
  );
}

function Secrets({ p, can }: { p: ProjectDetail; can: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const act = useAct(() => nivra.projects.setSecret(p.id, name, value), { quiet: true, done: "Secret saved", then: () => { setOpen(false); setName(""); setValue(""); } });
  return (
    <Card title="Secrets" right={can && <Dialog open={open} onOpenChange={setOpen} trigger={<button type="button" className="pill-line">Add a secret</button>} title="Add a secret" description="Stored encrypted and never shown again. A branch gets it only when you choose it for that execution.">
      <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
        <Field label="Name" hint="Letters, digits and underscores"><Input required pattern="[A-Za-z_][A-Za-z0-9_]*" value={name} onChange={(e) => setName(e.target.value)} className="font-mono" spellCheck={false} autoComplete="off" placeholder="DEPLOY_TOKEN" /></Field>
        <Field label="Value"><Input required type="password" autoComplete="new-password" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <FormError>{act.error && errorText(act.error)}</FormError>
        <button className="pill-ink w-full" disabled={act.isPending}>Save secret</button>
      </form>
    </Dialog>}>
      <ul className="divide-y divide-line text-sm">
        {p.secrets.map((s) => <li key={s.name} className="flex min-h-14 items-center justify-between gap-3"><span className="min-w-0"><span className="block truncate font-mono">{s.name}</span><span className="text-[13px] text-ink-3">Set <Time at={s.updated_at} /></span></span>
          {can && <Confirm trigger={<button type="button" aria-label={`Delete ${s.name}`} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"><X className="size-4" aria-hidden /></button>} title={`Delete ${s.name}?`} action="Delete secret" run={() => nivra.projects.removeSecret(p.id, s.name)} done="Secret deleted">Executions that ask for it will fail until you add it again.</Confirm>}</li>)}
        {!p.secrets.length && <li className="py-2 text-ink-3">None yet.</li>}
      </ul>
    </Card>
  );
}

export function ProjectScreen({ id }: { id: string }) {
  const can = useCan("developer");
  const q = useOne(["projects", id], () => nivra.projects.get(id));
  const archive = useAct((archived: boolean) => nivra.projects.update(id, { archived }), { done: (_, a) => (a ? "Project archived" : "Project restored") });
  const p = q.data;
  if (!p) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/projects", label: "All projects" }} /> : <PageLoading />;
  const places: [string, string, string][] = [["Executions", "executions", p.executions !== undefined ? count(p.executions, "execution") : "See them all"], ["Environments", "environments", p.environments !== undefined ? count(p.environments, "environment") : "See them all"], ["Templates", "templates", "Machines ready to fork"], ["Checkpoints", "checkpoints", "Moments to return to"], ["Forks", "forks", "Sets of machines"], ["Artifacts", "artifacts", "Patches and files"]];
  return (
    <>
      <PageHead title={p.name} back={{ href: "/app/projects", label: "Projects" }} right={can && (p.archived_at ? <button type="button" className="pill-line" onClick={() => archive.mutate(false)}>Restore project</button> : <><Link href={`/app/executions/new?project=${id}`} className="pill-ink">Start an execution</Link><button type="button" className="pill-quiet" disabled={archive.isPending} onClick={() => archive.mutate(true)}>Archive</button></>)}>{p.description || (p.archived_at ? "Archived" : null)}</PageHead>
      <ul className="card mb-6 grid grid-cols-2 overflow-hidden md:grid-cols-3 [&>li]:-mb-px [&>li]:-mr-px [&>li]:border-b [&>li]:border-r [&>li]:border-line">{places.map(([label, path, note]) => <li key={path}><Link href={`/app/${path}?project=${id}`} className="block p-5 transition-colors hover:bg-surface-2"><span className="block font-display text-lg font-semibold tracking-tight">{label}</span><span className="text-[13px] text-ink-3">{note}</span></Link></li>)}</ul>
      <div className="grid items-start gap-6 lg:grid-cols-2"><Policies p={p} can={can && !p.archived_at} /><Secrets p={p} can={can && !p.archived_at} /></div>
    </>
  );
}
