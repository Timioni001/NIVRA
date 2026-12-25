"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Camera, GitFork, Power, Trash2 } from "lucide-react";
import type { EnvironmentDetail } from "@nivra/sdk";
import { errorText, nivra, useAct, useCan, useOne } from "@/lib/api";
import { exact, memory, ms, seconds, timingName } from "@/lib/format";
import { Card, Empty, Facts, Failure, Id, PageHead, PageLoading, Problem, Stat, Time } from "../ui/basics";
import { Confirm, Dialog } from "../ui/dialog";
import { Field, FormError, Input } from "../ui/form";
import { NetworkField } from "../forms/parts";
import { Status } from "../ui/status";
import { Timeline } from "./events";

const REST = ["READY", "STOPPED", "FAILED", "DELETED"];

interface Ran { id: number; command: string; out?: string; code?: number; took?: number; error?: string }

/** One command at a time, each in a new shell. It is a console, not a terminal, and says so. */
function Console({ e }: { e: EnvironmentDetail }) {
  const [ran, setRan] = useState<Ran[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const back = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const command = text.trim();
    if (!command || busy) return;
    const id = Date.now();
    back.current = 0;
    setText(""); setBusy(true); setRan((r) => [...r, { id, command }]);
    const done = (more: Partial<Ran>) => { setRan((r) => r.map((x) => (x.id === id ? { ...x, ...more } : x))); setBusy(false); requestAnimationFrame(() => end.current?.scrollIntoView({ block: "nearest" })); };
    try { const r = await nivra.environments.exec(e.id, command, 60); done({ out: r.stdout + r.stderr, code: r.exit_code, took: r.duration_ms }); } catch (error) { done({ error: errorText(error) }); }
  };
  return (
    <Card title="Run a command">
      <div tabIndex={0} role="log" aria-label="Output" className="max-h-[420px] min-h-40 overflow-auto rounded-2xl border border-line bg-bg px-4 py-3 font-mono text-[13px] leading-6">
        {!ran.length && <p className="text-ink-3">Each command runs in a new shell in {e.workdir}, for up to a minute. Files and background processes stay.</p>}
        {ran.map((r) => (
          <div key={r.id} className="mb-3">
            <p className="break-words"><span className="select-none text-ink-3">$ </span>{r.command}</p>
            {r.out && <pre className="whitespace-pre-wrap break-words text-ink-2">{r.out}</pre>}
            {r.error ? <p className="text-err">{r.error}</p> : r.code === undefined ? <p className="text-ink-3">Running</p> : <p className="text-xs text-ink-3">{r.code === 0 ? "Finished" : `Exited with ${r.code}`} in {ms(r.took)}</p>}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={(ev) => void submit(ev)} className="mt-3 flex gap-2">
        <Input aria-label="Command" value={text} onChange={(ev) => setText(ev.target.value)} spellCheck={false} autoCapitalize="none" autoComplete="off" placeholder="ls -la" className="font-mono"
          onKeyDown={(k) => { if (k.key !== "ArrowUp" && k.key !== "ArrowDown") return; const next = Math.min(ran.length, Math.max(0, back.current + (k.key === "ArrowUp" ? 1 : -1))); back.current = next; k.preventDefault(); setText(next ? ran[ran.length - next]!.command : ""); }} />
        <button className="pill-ink h-11" disabled={busy || !text.trim()}>Run</button>
      </form>
    </Card>
  );
}

function TakeCheckpoint({ environment, trigger }: { environment: { id: string; name: string }; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const router = useRouter();
  const act = useAct(() => nivra.checkpoints.create({ environment_id: environment.id, name }), { quiet: true, done: "Capturing the checkpoint", then: (c) => { setOpen(false); router.push(`/app/checkpoints/${c.id}`); } });
  return (
    <Dialog trigger={trigger} open={open} onOpenChange={setOpen} title="Take a checkpoint" description="Keeps this machine's memory and disk as they are now. The machine carries on. Passwords and keys it is holding are kept too, so clear them first.">
      <form onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }} className="space-y-5">
        <Field label="Name"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Dependencies installed" /></Field>
        <FormError>{act.error && errorText(act.error)}</FormError>
        <button className="pill-ink w-full" disabled={act.isPending}>{act.isPending ? "Capturing" : "Take checkpoint"}</button>
      </form>
    </Dialog>
  );
}

function Policy({ e }: { e: EnvironmentDetail }) {
  const [value, setValue] = useState(e.network_policy_id ?? "");
  const act = useAct(() => nivra.environments.setNetworkPolicy(e.id, value || null), { done: "Network changed" });
  return <div className="space-y-3"><NetworkField projectId={e.project_id} value={value} onChange={setValue} />{value !== (e.network_policy_id ?? "") && <button type="button" className="pill-line" disabled={act.isPending} onClick={() => act.mutate(undefined)}>Change network</button>}</div>;
}

export function EnvironmentScreen({ id }: { id: string }) {
  const can = useCan("developer");
  const q = useOne(["environments", id], () => nivra.environments.get(id), (e) => !REST.includes(e.status));
  const start = useAct(() => nivra.environments.start(id), { done: "Starting the machine" });
  const stop = useAct(() => nivra.environments.stop(id), { done: "Stopping the machine" });
  const e = q.data;
  if (!e) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/environments", label: "All environments" }} /> : <PageLoading />;
  const up = e.status === "READY";
  return (
    <>
      <PageHead title={e.name} back={{ href: "/app/environments", label: "Environments" }} right={can && e.status !== "DELETED" && <>
        {up && <><Link href={`/app/forks/new?source=${e.id}`} className="pill-ink"><GitFork className="size-4" aria-hidden />Fork it</Link><TakeCheckpoint environment={e} trigger={<button type="button" className="pill-line"><Camera className="size-4" aria-hidden />Take a checkpoint</button>} />
          <Confirm trigger={<button type="button" className="pill-line"><Power className="size-4" aria-hidden />Stop</button>} title="Stop this machine?" action="Stop machine" run={() => stop.mutateAsync(undefined)}>Its disk is kept. Everything in memory is lost, including running processes. Take a checkpoint first to keep them.</Confirm></>}
        {e.status === "STOPPED" && <button type="button" className="pill-ink" disabled={start.isPending} onClick={() => start.mutate(undefined)}><Power className="size-4" aria-hidden />Start</button>}
        {["READY", "STOPPED", "FAILED"].includes(e.status) && <Confirm trigger={<button type="button" className="pill-quiet"><Trash2 className="size-4" aria-hidden />Destroy</button>} title={`Destroy ${e.name}?`} action="Destroy environment" run={() => nivra.environments.destroy(id)} done="Removing the environment">Its machine, disk and network are removed. Checkpoints you took from it stay.</Confirm>}
      </>}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2"><Status value={e.status} label={e.status === "PROVISIONING" ? "Starting" : undefined} /><span>{e.project_name}</span><span className="text-ink-3">Created <Time at={e.created_at} /></span></span>
      </PageHead>
      {e.error && <Problem>{e.error}</Problem>}
      <div className="card mb-6 grid grid-cols-2 gap-6 p-5 md:grid-cols-4">
        <Stat label="Size" value={`${e.cpus} CPU, ${memory(e.memory_mb)}`} /><Stat label="Ready in" value={e.ready_at ? ms(e.timings.machine_ms) : "Not ready yet"} sub="Until the machine ran" />
        <Stat label="Machine time" value={seconds(e.machine_seconds ?? 0)} sub="While it was running" /><Stat label="Removed" value={e.status === "DELETED" && e.deleted_at ? <Time at={e.deleted_at} /> : e.ttl_at ? new Date(e.ttl_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "By hand only"} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {up && can ? <Console e={e} /> : e.status !== "DELETED" && e.status !== "FAILED" && e.status !== "STOPPED" && <Card title="Getting ready"><p className="text-[15px] text-ink-2">You can run commands here as soon as the machine is ready.</p></Card>}
          <Card title="What happened"><Timeline events={e.events} /></Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Machine"><Facts rows={[["Id", <Id key="i" value={e.id} />], ["Virtax machine", e.machine_ref ? <Id key="m" value={e.machine_ref} /> : "None"], ["Image", <span key="im" className="break-all font-mono text-xs">{e.image}</span>], ["Folder", <code key="w" className="font-mono text-xs">{e.workdir}</code>],
            ["Made from", e.source_checkpoint_id ? <Link key="s" className="underline underline-offset-4" href={`/app/checkpoints/${e.source_checkpoint_id}`}>{e.source_checkpoint_name}</Link> : "An image"], ...(e.fork_group_id ? [["Fork", <Link key="f" className="underline underline-offset-4" href={`/app/forks/${e.fork_group_id}`}>Open the set</Link>] as [string, React.ReactNode]] : []),
            ...Object.entries(e.timings).map(([k, v]): [string, string] => [timingName(k), ms(v)])]} /></Card>
          {can && up && <Card title="Network"><Policy key={e.network_policy_id} e={e} /></Card>}
          <Card title="Checkpoints">{e.checkpoints.length ? <ul className="divide-y divide-line text-sm">{e.checkpoints.map((c) => <li key={c.id}><Link href={`/app/checkpoints/${c.id}`} className="flex min-h-11 items-center justify-between gap-4 hover:underline"><span className="truncate" title={exact(c.created_at)}>{c.name}</span><Status value={c.status} /></Link></li>)}</ul> : <p className="text-sm text-ink-3">None taken yet.</p>}</Card>
        </div>
      </div>
    </>
  );
}

export function ForkScreen({ id }: { id: string }) {
  const q = useOne(["forks", id], () => nivra.forks.get(id), (f) => f.environments.some((e) => !REST.includes(e.status)));
  const f = q.data;
  if (!f) return q.error ? <Failure error={q.error} retry={() => void q.refetch()} back={{ href: "/app/forks", label: "All forks" }} /> : <PageLoading />;
  return (
    <>
      <PageHead title={f.name} back={{ href: "/app/forks", label: "Forks" }}>From {f.checkpoint_id ? <Link href={`/app/checkpoints/${f.checkpoint_id}`} className="underline underline-offset-4">{f.checkpoint_name}</Link> : "a removed checkpoint"}, <Time at={f.created_at} /></PageHead>
      {f.environments.length ? <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{f.environments.map((e) => (
        <li key={e.id} className="card relative p-5 transition-colors hover:border-line-2">
          <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 break-words font-display text-lg font-semibold tracking-tight"><Link href={`/app/environments/${e.id}`} className="after:absolute after:inset-0">{e.name}</Link></h2><Status value={e.status} label={e.status === "PROVISIONING" ? "Forking" : undefined} /></div>
          {e.error && <p className="mt-3 text-sm text-err">{e.error}</p>}
          <Facts className="mt-3" rows={[["Copy the disk", ms(e.timings.disk_ms)], ["Start the machine", ms(e.timings.machine_ms)], ["Machine", e.machine_ref ? <code key="m" className="font-mono text-xs">{e.machine_ref}</code> : "None yet"]]} />
        </li>))}</ul> : <Empty title="These machines were removed" />}
    </>
  );
}
