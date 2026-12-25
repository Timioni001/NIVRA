"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useQuery } from "@/lib/query";
import type { ModelProvider, Role } from "@nivra/sdk";
import { errorText, fieldErrors, nivra, useAct, useCan, useList, useMe } from "@/lib/api";
import { bytes, count, memory } from "@/lib/format";
import { useProjects } from "../project";
import { Card, Code, Empty, Facts, Failure, PageHead, RowsLoading, Time } from "../ui/basics";
import { Confirm, Dialog } from "../ui/dialog";
import { Field, FormError, Input, Select } from "../ui/form";
import { Status } from "../ui/status";
import { ListView, Table } from "../ui/table";

const TABS: [string, string][] = [["", "Virtax"], ["/members", "Members"], ["/keys", "API keys"], ["/models", "Models"], ["/limits", "Limits"], ["/audit", "Audit log"]];
const NoAccess = ({ children }: { children: ReactNode }) => <Empty title="Only admins can see this">{children}</Empty>;

export function SettingsFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { data: me } = useMe();
  return (
    <>
      <PageHead title="Settings" art="ascii">{me ? <>For everyone in {me.organization.name}. You are {me.role === "viewer" || me.role === "developer" ? "a" : "an"} {me.role}.</> : <>&nbsp;</>}</PageHead>
      <nav aria-label="Settings" className="-mx-4 mb-6 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0"><ul className="flex gap-1">{TABS.map(([p, label]) => { const on = path === `/app/settings${p}`; return <li key={p}><Link href={`/app/settings${p}`} aria-current={on ? "page" : undefined} className={`-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm ${on ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>{label}</Link></li>; })}</ul></nav>
      {children}
    </>
  );
}

export function Connection() {
  const admin = useCan("admin");
  const q = useQuery({ queryKey: ["virtax"], queryFn: () => nivra.settings.virtax(), refetchInterval: 15_000 });
  const [endpoint, setEndpoint] = useState("");
  const [key, setKey] = useState("");
  const act = useAct(() => nivra.settings.connectVirtax({ endpoint, api_key: key }), { quiet: true, done: "Virtax connected", then: () => { setKey(""); setEndpoint(""); } });
  const errors = fieldErrors(act.error);
  const v = q.data;
  if (!v) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <RowsLoading />;
  const c = v.cluster;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card title="The cluster your machines run on" right={<Status value={v.source === "none" ? "disconnected" : v.status} />}>
        {v.source === "none" ? <p className="text-[15px] text-ink-2">No cluster is connected. NIVRA makes every machine, point and fork on a Virtax cluster of yours, so nothing can run until one is.</p>
          : <><Facts rows={[["Address", <code key="e" className="font-mono text-xs">{v.endpoint ?? "Set on the server"}</code>], ["Set by", v.source === "server" ? "The NIVRA server's settings" : "Your organization"], ["Last checked", v.checked_at ? <Time key="t" at={v.checked_at} /> : "Never"],
            ...(c ? [["Workers", c.workers], ["CPUs", c.cpus], ["Memory in use", `${bytes(c.memoryUsed)} of ${bytes(c.memory)}`], ["Storage in use", `${bytes(c.poolUsed)} of ${bytes(c.pool)}`], ["Machines", c.machines]] as [string, ReactNode][] : [])]} />
            {v.detail && <p role="alert" className="mt-4 text-sm text-err">{v.detail}</p>}</>}
        {admin && v.source === "organization" && <div className="mt-5"><Confirm trigger={<button type="button" className="pill-line">Disconnect</button>} title="Disconnect this cluster?" action="Disconnect Virtax" run={() => nivra.settings.disconnectVirtax()} done="Virtax disconnected">Destroy your environments first. NIVRA can&apos;t reach or remove machines on a cluster it isn&apos;t connected to.</Confirm></div>}
      </Card>
      {admin && <Card title={v.source === "organization" ? "Change the connection" : "Connect a cluster"}>
        <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
          <Field label="Control API address" hint="https://api.example.com, or a bare address on your own network" error={errors.endpoint}><Input required value={endpoint} onChange={(e) => setEndpoint(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="none" autoComplete="off" /></Field>
          <Field label="API key" hint="Stored encrypted. It never reaches a guest machine or this page again." error={errors.api_key}><Input required type="password" autoComplete="new-password" value={key} onChange={(e) => setKey(e.target.value)} /></Field>
          <FormError>{act.error && !Object.keys(errors).length && errorText(act.error)}</FormError>
          <button className="pill-ink" disabled={act.isPending}>{act.isPending ? "Checking the connection" : "Check and save"}</button>
        </form>
      </Card>}
    </div>
  );
}

const ROLES: [Role, string][] = [["owner", "Owner: everything"], ["admin", "Admin: people, keys and settings"], ["developer", "Developer: make and run things"], ["viewer", "Viewer: look only"]];

export function Members() {
  const { data: me } = useMe();
  const admin = useCan("admin");
  const q = useQuery({ queryKey: ["members"], queryFn: () => nivra.settings.members() });
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("developer");
  const [token, setToken] = useState<string>();
  const invite = useAct(() => nivra.settings.invite({ email, role }), { quiet: true, then: (i) => setToken(i.token) });
  const change = useAct((v: { id: string; role: Role }) => nivra.settings.setRole(v.id, v.role), { done: "Role changed" });
  const revoke = useAct((id: string) => nivra.settings.revokeInvitation(id), { done: "Invitation withdrawn" });
  if (!q.data) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <RowsLoading />;
  return (
    <div className="space-y-6">
      <Card title="Members" flush right={admin && <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setToken(undefined); setEmail(""); invite.reset(); } }} trigger={<button type="button" className="pill-ink">Invite someone</button>} title={token ? "Send them this link" : "Invite someone"} description={token ? `It works once, for ${email}, for 7 days. NIVRA doesn't send email, so pass it on yourself. It isn't shown again.` : undefined}>
        {token ? <Code title="Invitation link" text={`${location.origin}/signup?invitation=${token}`} /> : <form onSubmit={(e) => { e.preventDefault(); invite.mutate(undefined); }} className="space-y-5">
          <Field label="Email"><Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.slice(1).map(([r, t]) => <option key={r} value={r}>{t}</option>)}</Select></Field>
          <FormError>{invite.error && errorText(invite.error)}</FormError>
          <button className="pill-ink w-full" disabled={invite.isPending}>Make an invitation link</button>
        </form>}
      </Dialog>}>
        <ul className="divide-y divide-line border-t border-line">{q.data.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5"><span className="min-w-0 flex-1 basis-48"><span className="block truncate text-[15px] font-medium">{m.name}{m.id === me?.user.id && <span className="font-normal text-ink-3"> (you)</span>}</span><span className="block truncate text-[13px] text-ink-3">{m.email}</span></span>
            {admin ? <Select aria-label={`Role of ${m.name}`} className="w-40" value={m.role} onChange={(e) => change.mutate({ id: m.id, role: e.target.value as Role })}>{ROLES.map(([r, t]) => <option key={r} value={r} disabled={r === "owner" && me?.role !== "owner"}>{t.split(":")[0]}</option>)}</Select> : <span className="text-sm text-ink-2">{ROLES.find(([r]) => r === m.role)![1].split(":")[0]}</span>}
            {admin && <Confirm trigger={<button type="button" className="pill-quiet">Remove<span className="sr-only"> {m.name}</span></button>} title={`Remove ${m.name}?`} action="Remove member" run={() => nivra.settings.removeMember(m.id)} done="Member removed">They lose access at once, and the API keys they made stop working.</Confirm>}</li>))}</ul>
      </Card>
      {q.data.invitations.length > 0 && <Card title="Waiting for an answer" flush><ul className="divide-y divide-line border-t border-line">{q.data.invitations.map((i) => <li key={i.id} className="flex items-center justify-between gap-4 px-5 py-3"><span className="min-w-0"><span className="block truncate text-[15px]">{i.email}</span><span className="text-[13px] text-ink-3">As {i.role}, until {new Date(i.expires_at).toLocaleDateString("en-GB")}</span></span>{admin && <button type="button" className="pill-quiet" onClick={() => revoke.mutate(i.id)}>Withdraw</button>}</li>)}</ul></Card>}
    </div>
  );
}

export function Keys() {
  const can = useCan("developer");
  const admin = useCan("admin");
  const { data: projects } = useProjects();
  const q = useQuery({ queryKey: ["api-keys"], queryFn: async () => (await nivra.settings.apiKeys()).data });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("developer");
  const [project, setProject] = useState("");
  const [days, setDays] = useState("90");
  const [made, setMade] = useState<string>();
  const act = useAct(() => nivra.settings.createApiKey({ name, role, project_id: project || null, expires_in_days: days ? Number(days) : null }), { quiet: true, then: (k) => setMade(k.key) });
  if (!q.data) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <RowsLoading />;
  return (
    <Card title="API keys" flush right={can && <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setMade(undefined); setName(""); act.reset(); } }} trigger={<button type="button" className="pill-ink">Create a key</button>} title={made ? "Copy your key now" : "Create an API key"} description={made ? "NIVRA keeps only a fingerprint of it, so it can't be shown again." : "For the nivra command, the SDK and the REST API."}>
      {made ? <div className="space-y-4"><Code title="API key" text={made} /><Code title="Then, in the NIVRA folder" text={`npx nivra login --url ${location.origin}`} /></div> : <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
        <Field label="Name"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Laptop" autoComplete="off" /></Field>
        <Field label="It can"><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{admin && <option value="admin">Change settings, make and run things</option>}<option value="developer">Make and run things</option><option value="viewer">Look only</option></Select></Field>
        <Field label="In"><Select value={project} onChange={(e) => setProject(e.target.value)}><option value="">Every project</option>{projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Stops working after"><Select value={days} onChange={(e) => setDays(e.target.value)}><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option><option value="">Never</option></Select></Field>
        <FormError>{act.error && errorText(act.error)}</FormError>
        <button className="pill-ink w-full" disabled={act.isPending}>Create key</button>
      </form>}
    </Dialog>}>
      {q.data.length ? <Table items={q.data} label="API keys" columns={[{ head: "Name", cell: (k) => k.name }, { head: "Key", cell: (k) => <code className="font-mono text-xs">{k.prefix}…</code> }, { head: "Role", cell: (k) => k.role }, { head: "Project", cell: (k) => projects?.find((p) => p.id === k.project_id)?.name ?? "Every project" }, { head: "Last used", cell: (k) => (k.last_used_at ? <Time at={k.last_used_at} /> : "Never") }, { head: "Expires", cell: (k) => (k.expires_at ? new Date(k.expires_at).toLocaleDateString("en-GB") : "Never") },
        { head: "Revoke", phone: "side", cell: (k) => <Confirm trigger={<button type="button" className="pill-quiet -my-2">Revoke<span className="sr-only"> {k.name}</span></button>} title={`Revoke ${k.name}?`} action="Revoke key" run={() => nivra.settings.revokeApiKey(k.id)} done="Key revoked">Anything using it stops working at once.</Confirm> }]} /> : <p className="px-5 pb-6 text-[15px] text-ink-2">None yet. Create one to use the command line, the SDK or the API.</p>}
    </Card>
  );
}

const PRESET: Record<ModelProvider["kind"], { base_url: string; model: string }> = { anthropic: { base_url: "https://api.anthropic.com", model: "claude-opus-5-6" }, "openai-compatible": { base_url: "https://api.openai.com/v1", model: "" } };
export function Models() {
  const admin = useCan("admin");
  const q = useQuery({ queryKey: ["model-providers"], queryFn: async () => (await nivra.settings.modelProviders()).data });
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ModelProvider["kind"]>("anthropic");
  const [f, setF] = useState({ name: "", ...PRESET.anthropic, api_key: "" });
  const act = useAct(() => nivra.settings.createModelProvider({ ...f, kind }), { quiet: true, done: "Model connected", then: () => { setOpen(false); setF({ name: "", ...PRESET[kind], api_key: "" }); } });
  const errors = fieldErrors(act.error);
  if (!q.data) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} /> : <RowsLoading />;
  return (
    <Card title="Models your branches can use" flush right={admin && <Dialog open={open} onOpenChange={setOpen} trigger={<button type="button" className="pill-ink">Connect a model</button>} title="Connect a model" description="NIVRA calls the model itself and runs the commands it asks for in the branch's machine. The key stays on the server and never enters a machine.">
      <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
        <Field label="Speaks"><Select value={kind} onChange={(e) => { const k = e.target.value as ModelProvider["kind"]; setKind(k); setF((x) => ({ ...x, ...PRESET[k] })); }}><option value="anthropic">Anthropic Messages API</option><option value="openai-compatible">OpenAI-compatible chat API</option></Select></Field>
        <Field label="Name" error={errors.name}><Input required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" /></Field>
        <Field label="Address" error={errors.base_url}><Input required type="url" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} className="font-mono" /></Field>
        <Field label="Model id" error={errors.model}><Input required value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} className="font-mono" spellCheck={false} autoComplete="off" /></Field>
        <Field label="API key" error={errors.api_key}><Input required type="password" autoComplete="new-password" value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} /></Field>
        <FormError>{act.error && !Object.keys(errors).length && errorText(act.error)}</FormError>
        <button className="pill-ink w-full" disabled={act.isPending}>Connect model</button>
      </form>
    </Dialog>}>
      {q.data.length ? <Table items={q.data} label="Models" columns={[{ head: "Name", cell: (p) => p.name }, { head: "Model", cell: (p) => <code className="font-mono text-xs">{p.model}</code> }, { head: "Address", cell: (p) => p.base_url }, { head: "Added", cell: (p) => <Time at={p.created_at} /> }, ...(admin ? [{ head: "Remove", phone: "side" as const, cell: (p: ModelProvider) => <Confirm trigger={<button type="button" className="pill-quiet -my-2">Remove<span className="sr-only"> {p.name}</span></button>} title={`Remove ${p.name}?`} action="Remove model" run={() => nivra.settings.removeModelProvider(p.id)} done="Model removed">Branches that use it will fail.</Confirm> }] : [])]} /> : <p className="max-w-2xl px-5 pb-6 text-[15px] text-ink-2">None yet, and none is needed: branches can run any command, or your own agent. Connect a model to have NIVRA drive it for you.</p>}
    </Card>
  );
}

export function Limits() {
  const owner = useCan("owner");
  const { data: me } = useMe();
  if (!me) return <RowsLoading />;
  return <LimitForm key={me.organization.id} o={me.organization} can={owner} />;
}
function LimitForm({ o, can }: { o: { max_machines: number; max_cpus: number; max_memory_mb: number; max_timeout_s: number }; can: boolean }) {
  const [f, setF] = useState({ machines: o.max_machines, cpus: o.max_cpus, gb: o.max_memory_mb / 1024, hours: o.max_timeout_s / 3600 });
  const act = useAct(() => nivra.settings.setQuotas({ max_machines: f.machines, max_cpus: f.cpus, max_memory_mb: Math.round(f.gb * 1024), max_timeout_s: Math.round(f.hours * 3600) }), { quiet: true, done: "Limits saved" });
  if (!can) return <Card title="Limits"><Facts rows={[["Machines at once", o.max_machines], ["CPUs at once", o.max_cpus], ["Memory at once", memory(o.max_memory_mb)], ["Longest a branch may run", count(o.max_timeout_s / 3600, "hour")]]} /></Card>;
  const n = (label: string, key: keyof typeof f, hint: string, step = 1, min = 1) => <Field label={label} hint={hint}><Input type="number" inputMode="decimal" required min={min} step={step} value={f[key] || ""} onChange={(e) => setF({ ...f, [key]: Number(e.target.value) })} /></Field>;
  return (
    <Card title="Limits" className="max-w-2xl">
      <p className="mb-6 text-[15px] text-ink-2">Work that would go over a limit waits in the queue until something finishes.</p>
      <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">{n("Machines at once", "machines", "Environments and branches together")}{n("CPUs at once", "cpus", "Reserved, whether busy or not")}{n("Memory at once, in GB", "gb", "Reserved, whether used or not", 0.125, 0.125)}{n("Longest a branch may run, in hours", "hours", "Up to 24", 0.25, 0.25)}</div>
        <FormError>{act.error && errorText(act.error)}</FormError>
        <button className="pill-ink" disabled={act.isPending}>Save limits</button>
      </form>
    </Card>
  );
}

export function Audit() {
  const admin = useCan("admin");
  const { data: me } = useMe();
  const list = useList(["audit"], (cursor) => nivra.auditEvents({ limit: 50, cursor }));
  if (me && !admin) return <NoAccess>The audit log lists who changed what. Ask an admin if you need something from it.</NoAccess>;
  return <ListView list={list} label="Audit log" empty={<Empty title="Nothing has been changed yet" />} columns={[{ head: "What", cell: (e) => e.action.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase()) }, { head: "Who", cell: (e) => `${e.actor_name}${e.actor_type === "api_key" ? " (API key)" : ""}` }, { head: "On", phone: "hide", cell: (e) => <code className="font-mono text-xs">{e.target_id ?? "The organization"}</code> }, { head: "When", phone: "side", cell: (e) => <Time at={e.at} />, className: "whitespace-nowrap" }]} />;
}
