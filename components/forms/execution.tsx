"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { useQuery } from "@/lib/query";
import type { Agent, BranchInput } from "@nivra/sdk";
import { nivra, useAct } from "@/lib/api";
import { count } from "@/lib/format";
import { variables } from "@/lib/parse";
import { ProjectField, useProjectChoice } from "../project";
import { Card } from "../ui/basics";
import { Area, Field, Input, Select } from "../ui/form";
import { EnvField, FormPage, NetworkField, SourceField, errorsOf, sourceOf } from "./parts";

type Kind = Agent["kind"];
interface Draft { key: number; name: string; kind: Kind; command: string; playbook: "algorithm" | "memory" | "database" | "profile"; provider: string; check: string; extra: string }

const KINDS: [Kind, string][] = [["command", "Run a command"], ["external", "Run my own agent"], ["model", "Use a model"], ["demo", "Demo engineer"]];
const PLAYBOOKS: [Draft["playbook"], string][] = [["algorithm", "Better algorithm"], ["memory", "Less memory"], ["database", "Fewer queries"], ["profile", "Profile first"]];
let keys = 0;
const draft = (over: Partial<Draft> = {}): Draft => ({ key: ++keys, name: "", kind: "command", command: "", playbook: "algorithm", provider: "", check: "", extra: "", ...over });
const letter = (i: number) => String.fromCharCode(65 + i);

export function NewExecution() {
  const router = useRouter();
  const query = useSearchParams();
  const [project, setProject] = useProjectChoice();
  const [name, setName] = useState("");
  const [source, setSource] = useState(query.get("source") ?? "");
  const [task, setTask] = useState("");
  const [branches, setBranches] = useState<Draft[]>(() => [draft(), draft()]);
  const [policy, setPolicy] = useState("");
  const [timeout, setTimeout_] = useState("900");
  const [keep, setKeep] = useState<"never" | "success" | "always">("success");
  const [tries, setTries] = useState("1");
  const [vars, setVars] = useState("");
  const [secrets, setSecrets] = useState<string[]>([]);
  const providers = useQuery({ queryKey: ["model-providers"], queryFn: async () => (await nivra.settings.modelProviders()).data });
  const detail = useQuery({ queryKey: ["projects", project], enabled: Boolean(project), queryFn: () => nivra.projects.get(project!) });
  const parsed = variables(vars);

  const set = (i: number, over: Partial<Draft>) => setBranches((all) => all.map((b, k) => (k === i ? { ...b, ...over } : b)));
  const agentOf = (b: Draft): Agent => b.kind === "command" ? { kind: "command", command: b.command } : b.kind === "external" ? { kind: "external", command: b.command } : b.kind === "demo" ? { kind: "demo", playbook: b.playbook }
    : { kind: "model", provider_id: b.provider || providers.data?.[0]?.id || "", check: b.check || undefined };
  const act = useAct(() => nivra.executions.submit({
    project_id: project!, name, source: sourceOf(source), env: parsed.env, secrets,
    branches: branches.map((b, i): BranchInput => ({ name: b.name || (b.kind === "demo" ? PLAYBOOKS.find(([p]) => p === b.playbook)![1] : `Branch ${letter(i)}`), task: [task, b.extra].filter((t) => t.trim()).join("\n\n"), agent: agentOf(b), timeout_s: Number(timeout), max_attempts: Number(tries), checkpoint: keep, network_policy_id: policy || null })),
  }), { quiet: true, done: "Execution submitted", then: (e) => router.push(`/app/executions/${e.id}`) });
  const errors = errorsOf(act.error);

  return (
    <FormPage title="Start an execution" back={{ href: "/app/executions", label: "Executions" }} action={`Run ${count(branches.length, "branch", "branches")}`} busy={act.isPending || act.isSuccess} submit={() => { if (!parsed.error) act.mutate(undefined); }} error={act.error}
      intro="Give one task to several branches. Each branch gets its own fork of the same machine, so they can't get in each other's way."
      aside={<>
        <Field label="Time limit"><Select value={timeout} onChange={(e) => setTimeout_(e.target.value)}><option value="300">5 minutes</option><option value="900">15 minutes</option><option value="3600">1 hour</option><option value="14400">4 hours</option></Select></Field>
        <Field label="Keep a checkpoint" hint="Lets you open or fork a branch's machine later"><Select value={keep} onChange={(e) => setKeep(e.target.value as typeof keep)}><option value="success">When a branch succeeds</option><option value="always">Always</option><option value="never">Never</option></Select></Field>
        <NetworkField projectId={project} value={policy} onChange={setPolicy} />
        <Field label="Attempts" hint="A failed branch starts over on a fresh fork"><Select value={tries} onChange={(e) => setTries(e.target.value)}>{[1, 2, 3, 5].map((n) => <option key={n}>{n}</option>)}</Select></Field>
      </>}>
      <Card title="Task">
        <div className="space-y-5">
          <ProjectField value={project} onChange={setProject} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name" error={errors.name}><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
            <SourceField projectId={project} value={source} onChange={setSource} error={errors.source} />
          </div>
          <Field label="What should be done" optional={!branches.some((b) => b.kind === "external" || b.kind === "model")} hint="Every branch gets this. A command can read it from the file named in NIVRA_TASK_FILE."><Area value={task} onChange={(e) => setTask(e.target.value)} required={branches.some((b) => (b.kind === "external" || b.kind === "model") && !b.extra)} /></Field>
        </div>
      </Card>

      <Card title="Branches" right={<button type="button" className="pill-line" onClick={() => { setBranches(PLAYBOOKS.map(([playbook, label]) => draft({ kind: "demo", playbook, name: label }))); setTask((t) => t || "The nightly order job is slow. Make it cheaper to run without changing what it returns."); setName((n) => n || "Speed up the nightly job"); }}>Use the four demo engineers</button>}>
        <ol className="space-y-4">
          {branches.map((b, i) => (
            <li key={b.key} className="rounded-2xl border border-line p-4">
              <div className="mb-4 flex items-center gap-3">
                <span className="w-7 font-display text-2xl font-semibold" aria-hidden>{letter(i)}</span>
                <Input aria-label={`Name of branch ${letter(i)}`} placeholder={`Name branch ${letter(i)}`} maxLength={60} value={b.name} onChange={(e) => set(i, { name: e.target.value })} />
                <button type="button" aria-label={`Copy branch ${letter(i)}`} disabled={branches.length >= 26} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-3 hover:text-ink" onClick={() => setBranches((all) => [...all.slice(0, i + 1), draft({ ...b, key: ++keys }), ...all.slice(i + 1)])}><Copy className="size-4" aria-hidden /></button>
                <button type="button" aria-label={`Remove branch ${letter(i)}`} disabled={branches.length === 1} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-3 hover:text-ink disabled:opacity-40" onClick={() => setBranches((all) => all.filter((_, k) => k !== i))}><Trash2 className="size-4" aria-hidden /></button>
              </div>
              <div className="grid gap-4 sm:grid-cols-[190px_1fr]">
                <Field label="How"><Select value={b.kind} onChange={(e) => set(i, { kind: e.target.value as Kind })}>{KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</Select></Field>
                {(b.kind === "command" || b.kind === "external") && <Field label="Command" error={errors[`branches.${i}.agent.command`]} hint={b.kind === "external" ? "Your agent's own command line. It finds the task in NIVRA_TASK_FILE." : undefined}><Area required value={b.command} onChange={(e) => set(i, { command: e.target.value })} spellCheck={false} className="min-h-11 font-mono" rows={2} /></Field>}
                {b.kind === "demo" && <Field label="Approach" hint="A small rule-based program that works on the sample app. It uses no model."><Select value={b.playbook} onChange={(e) => set(i, { playbook: e.target.value as Draft["playbook"] })}>{PLAYBOOKS.map(([p, label]) => <option key={p} value={p}>{label}</option>)}</Select></Field>}
                {b.kind === "model" && (providers.data?.length ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Model"><Select value={b.provider || providers.data[0]!.id} onChange={(e) => set(i, { provider: e.target.value })}>{providers.data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><Field label="Check command" optional hint="Must pass before the branch counts as done"><Input value={b.check} onChange={(e) => set(i, { check: e.target.value })} spellCheck={false} className="font-mono" /></Field></div>
                  : <p className="self-center text-sm text-ink-2">No model is connected. <Link href="/app/settings/models" className="underline underline-offset-2">Connect one in Settings</Link>.</p>)}
                {(b.kind === "external" || b.kind === "model") && <Field label="Only for this branch" optional className="sm:col-span-2"><Area rows={2} className="min-h-11" value={b.extra} onChange={(e) => set(i, { extra: e.target.value })} placeholder="Take a different approach: start by profiling." /></Field>}
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="pill-line mt-4" disabled={branches.length >= 26} onClick={() => setBranches((all) => [...all, draft()])}><Plus className="size-4" aria-hidden />Add a branch</button>
      </Card>

      <details className="card group p-5">
        <summary className="min-h-8 cursor-pointer font-display text-lg font-semibold tracking-tight">Variables and secrets</summary>
        <div className="mt-5 space-y-6">
          <EnvField value={vars} onChange={setVars} error={parsed.error ?? errors.env} />
          <fieldset><legend className="mb-1.5 text-sm font-medium">Project secrets</legend>
            {detail.data?.secrets.length ? detail.data.secrets.map((s) => <label key={s.name} className="flex min-h-11 items-center gap-3 font-mono text-sm"><input type="checkbox" className="size-5 accent-[var(--color-ink)]" checked={secrets.includes(s.name)} onChange={(e) => setSecrets((all) => (e.target.checked ? [...all, s.name] : all.filter((x) => x !== s.name)))} />{s.name}</label>)
              : <p className="text-sm text-ink-3">This project has no secrets. <Link className="underline underline-offset-2" href={`/app/projects/${project}`}>Add one</Link></p>}
            <p className="mt-1.5 text-[13px] text-ink-3">Given to the branches you start here, as environment variables. A checkpoint a branch leaves can hold whatever it kept in memory or on disk.</p>
          </fieldset>
        </div>
      </details>
    </FormPage>
  );
}
