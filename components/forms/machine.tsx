"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { FileInput } from "@nivra/sdk";
import { nivra, useAct } from "@/lib/api";
import { commands, variables } from "@/lib/parse";
import { ProjectField, useProjectChoice } from "../project";
import { Card } from "../ui/basics";
import { Field, Input, Seg } from "../ui/form";
import { EnvField, FilesField, FormPage, MachineFields, NetworkField, SetupField, SourceField, TtlField, errorsOf, sourceOf, type MachineInput } from "./parts";

const WORKDIR = "/workspace";
const IMAGE = "docker.io/library/python:3.13-slim-bookworm";

function useMachine() {
  const [machine, setMachine] = useState<MachineInput>({ image: IMAGE, cpus: 1, memory_mb: 512 });
  const [setup, setSetup] = useState("");
  const [vars, setVars] = useState("");
  const [files, setFiles] = useState<FileInput[]>([]);
  const parsed = variables(vars);
  return { machine, setMachine, setup, setSetup, vars, setVars, files, setFiles, badEnv: parsed.error, body: () => ({ ...machine, workdir: WORKDIR, env: parsed.env, setup: commands(setup), files }) };
}
type Machine = ReturnType<typeof useMachine>;

function MachineCard({ m, errors }: { m: Machine; errors: Record<string, string> }) {
  return (
    <Card title="The machine">
      <div className="space-y-6">
        <MachineFields value={m.machine} onChange={m.setMachine} errors={errors} />
        <FilesField value={m.files} onChange={m.setFiles} workdir={WORKDIR} />
        <SetupField value={m.setup} onChange={m.setSetup} errors={errors} />
        <EnvField value={m.vars} onChange={m.setVars} error={m.badEnv ?? errors.env} />
      </div>
    </Card>
  );
}

export function NewTemplate() {
  const router = useRouter();
  const from = useSearchParams().get("environment") ?? "";
  const [project, setProject] = useProjectChoice();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [policy, setPolicy] = useState("");
  const [source, setSource] = useState(from);
  const [mode, setMode] = useState<"image" | "environment">(from ? "environment" : "image");
  const m = useMachine();
  const act = useAct(() => nivra.templates.create({ project_id: project!, name, description, ...(mode === "image" ? { ...m.body(), network_policy_id: policy || null } : { environment_id: source }) }), { quiet: true, done: "Building the template", then: (t) => router.push(`/app/templates/${t.id}`) });
  const errors = errorsOf(act.error);
  const sample = useAct(async () => (await fetch("/sample")).json() as Promise<{ image: string; files: FileInput[]; setup: string[] }>, {
    then: (s) => { setName((n) => n || "orderbook"); setDescription((d) => d || "Python with the sample app, a seeded database and passing tests"); m.setMachine({ image: s.image, cpus: 1, memory_mb: 384 }); m.setFiles(s.files); m.setSetup(s.setup.join("\n")); toast.success("The sample app is filled in below"); },
  });
  return (
    <FormPage title="Build a template" back={{ href: "/app/templates", label: "Templates" }} action="Build template" busy={act.isPending || act.isSuccess} submit={() => { if (!m.badEnv) act.mutate(undefined); }} error={act.error}
      intro="Set a machine up once. NIVRA boots it, runs your setup, and captures its memory and disk. Every fork then starts where setup ended."
      aside={<>{mode === "image" && <NetworkField projectId={project} value={policy} onChange={setPolicy} hint="Used while building. Setup that downloads packages needs a way out." />}<p className="text-[13px] leading-relaxed text-ink-3">The build machine is removed once its point is captured. Building again under the same name makes a new version.</p></>}>
      <Card title="Template" right={<button type="button" className="pill-line" disabled={sample.isPending} onClick={() => { setMode("image"); sample.mutate(undefined); }}>Use the sample app</button>}>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField value={project} onChange={setProject} />
          <Field label="Name" error={errors.name}><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
          <Field label="Description" optional className="sm:col-span-2"><Input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        <div className="mt-6"><Seg label="Build from" value={mode} onChange={setMode} options={[["image", "An image"], ["environment", "A running environment"]]} /></div>
        {mode === "environment" && <div className="mt-5"><SourceField projectId={project} value={source} onChange={setSource} error={errors.environment_id} label="Environment" /></div>}
      </Card>
      {mode === "image" && <MachineCard m={m} errors={errors} />}
    </FormPage>
  );
}

export function NewEnvironment() {
  const router = useRouter();
  const query = useSearchParams();
  const from = query.get("template") ?? query.get("checkpoint") ?? "";
  const [project, setProject] = useProjectChoice();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"image" | "point">(from ? "point" : "image");
  const [source, setSource] = useState(from);
  const [policy, setPolicy] = useState("");
  const [ttl, setTtl] = useState("480");
  const m = useMachine();
  const act = useAct(() => nivra.environments.create({ project_id: project!, name, network_policy_id: policy || null, ttl_minutes: ttl ? Number(ttl) : undefined, ...(mode === "image" ? m.body() : source.startsWith("tpl_") ? { template_id: source } : { checkpoint_id: source }) }), { quiet: true, done: "Making the environment", then: (e) => router.push(`/app/environments/${e.id}`) });
  const errors = errorsOf(act.error);
  return (
    <FormPage title="Create an environment" back={{ href: "/app/environments", label: "Environments" }} action="Create environment" busy={act.isPending || act.isSuccess} submit={() => { if (!m.badEnv) act.mutate(undefined); }} error={act.error}
      intro="A Linux machine of your own that keeps running until you remove it."
      aside={<><NetworkField projectId={project} value={policy} onChange={setPolicy} /><TtlField value={ttl} onChange={setTtl} /></>}>
      <Card title="Environment">
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField value={project} onChange={setProject} />
          <Field label="Name" error={errors.name}><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
        </div>
        <div className="mt-6"><Seg label="Start from" value={mode} onChange={setMode} options={[["image", "An image"], ["point", "A template or checkpoint"]]} /></div>
        {mode === "point" && <div className="mt-5"><SourceField projectId={project} value={source.startsWith("env_") ? "" : source} onChange={setSource} /></div>}
      </Card>
      {mode === "image" && <MachineCard m={m} errors={errors} />}
    </FormPage>
  );
}

export function NewFork() {
  const router = useRouter();
  const query = useSearchParams();
  const [project, setProject] = useProjectChoice();
  const [name, setName] = useState("");
  const [source, setSource] = useState(query.get("source") ?? "");
  const [n, setN] = useState(2);
  const [policy, setPolicy] = useState("");
  const [ttl, setTtl] = useState("480");
  const act = useAct(() => nivra.forks.create({ project_id: project!, name, source: sourceOf(source), count: n, network_policy_id: policy || null, ttl_minutes: ttl ? Number(ttl) : undefined }), { quiet: true, done: "Forking", then: (f) => router.push(`/app/forks/${f.id}`) });
  const errors = errorsOf(act.error);
  return (
    <FormPage title="Fork machines" back={{ href: "/app/forks", label: "Forks" }} action={n === 1 ? "Fork 1 machine" : `Fork ${n} machines`} busy={act.isPending || act.isSuccess} submit={() => act.mutate(undefined)} error={act.error}
      intro="Make several machines from one point. Each starts with the same memory and disk and goes its own way from there."
      aside={<><NetworkField projectId={project} value={policy} onChange={setPolicy} /><TtlField value={ttl} onChange={setTtl} /></>}>
      <Card title="Fork">
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField value={project} onChange={setProject} />
          <Field label="Name" error={errors.name}><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
          <SourceField projectId={project} value={source} onChange={setSource} error={errors.source} />
          <Field label="Machines" hint="1 to 26" error={errors.count}><Input type="number" inputMode="numeric" min={1} max={26} required value={n || ""} onChange={(e) => setN(Number(e.target.value))} /></Field>
        </div>
      </Card>
    </FormPage>
  );
}
