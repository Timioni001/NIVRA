"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { FolderUp, X } from "lucide-react";
import { useQuery } from "@/lib/query";
import type { FileInput, Source } from "@nivra/sdk";
import { errorText, fieldErrors, nivra } from "@/lib/api";
import { bytes, count, memory } from "@/lib/format";
import { useProjects } from "../project";
import { Empty, PageHead, PageLoading } from "../ui/basics";
import { Area, Field, FormError, Input, Select } from "../ui/form";
import { toast } from "sonner";

const SIZES = [256, 384, 512, 1024, 2048, 4096, 8192, 16_384, 32_768];
const CPUS = [1, 2, 4, 8, 16, 32];

/** A page that makes one thing. Without a project there is nowhere to put it, so it says that first. */
export function FormPage({ title, intro, back, submit, busy, error, action, children, aside }: { title: string; intro: ReactNode; back: { href: string; label: string }; submit: () => void; busy: boolean; error?: unknown; action: string; children: ReactNode; aside?: ReactNode }) {
  const { data: projects } = useProjects();
  if (!projects) return <PageLoading />;
  if (!projects.some((p) => !p.archived_at)) return <><PageHead title={title} back={back} /><Empty title="Create a project first" art="dawn" action={<Link href="/app/projects?new=1" className="pill-ink">Create a project</Link>}>A project holds your environments, templates and executions.</Empty></>;
  return (
    <>
      <PageHead title={title} back={back}>{intro}</PageHead>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); submit(); }} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" noValidate={false}>
        <div className="min-w-0 space-y-6">{children}</div>
        <div className="card space-y-4 p-5 lg:sticky lg:top-20">
          {aside}
          <FormError>{error ? errorText(error) : undefined}</FormError>
          <button className="pill-ink h-12 w-full" disabled={busy}>{busy ? "Working" : action}</button>
        </div>
      </form>
    </>
  );
}
export const errorsOf = fieldErrors;

export interface MachineInput { image: string; cpus: number; memory_mb: number }
export function MachineFields({ value, onChange, errors }: { value: MachineInput; onChange: (v: MachineInput) => void; errors: Record<string, string> }) {
  return (
    <div className="grid gap-5 sm:grid-cols-[1fr_120px_140px]">
      <Field label="Image" hint="Any Linux container image" error={errors.image}><Input required value={value.image} onChange={(e) => onChange({ ...value, image: e.target.value })} spellCheck={false} autoCapitalize="none" className="font-mono" /></Field>
      <Field label="CPUs" error={errors.cpus}><Select value={value.cpus} onChange={(e) => onChange({ ...value, cpus: Number(e.target.value) })}>{CPUS.map((n) => <option key={n}>{n}</option>)}</Select></Field>
      <Field label="Memory" error={errors.memory_mb}><Select value={value.memory_mb} onChange={(e) => onChange({ ...value, memory_mb: Number(e.target.value) })}>{SIZES.map((n) => <option key={n} value={n}>{memory(n)}</option>)}</Select></Field>
    </div>
  );
}
export const SetupField = ({ value, onChange, errors }: { value: string; onChange: (v: string) => void; errors: Record<string, string> }) =>
  <Field label="Setup commands" optional hint="One per line, run in order as root. If one fails, the build stops and shows its output." error={errors.setup}><Area value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} className="font-mono" placeholder={"apt-get install -y git\npip install -r requirements.txt"} /></Field>;
export const EnvField = ({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) =>
  <Field label="Environment variables" optional hint="NAME=VALUE, one per line. Put passwords and keys in project secrets instead: these stay readable, and a checkpoint keeps them." error={error}><Area value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} className="font-mono" /></Field>;

export function NetworkField({ projectId, value, onChange, hint }: { projectId: string | undefined; value: string; onChange: (v: string) => void; hint?: string }) {
  const { data } = useQuery({ queryKey: ["projects", projectId], enabled: Boolean(projectId), queryFn: () => nivra.projects.get(projectId!) });
  return (
    <Field label="Network" hint={hint ?? <>Machines can&apos;t reach the internet unless a policy lets them. <Link className="underline underline-offset-2" href={`/app/projects/${projectId}`}>Edit policies</Link></>}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}><option value="">No way out</option>{data?.network_policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
    </Field>
  );
}

const SKIP = /(^|\/)(\.git|node_modules|__pycache__|\.venv|\.env)(\/|$)/;
const LIMIT = 6_000_000;
async function encode(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(text);
}
export function FilesField({ value, onChange, workdir }: { value: FileInput[]; onChange: (v: FileInput[]) => void; workdir: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const take = async (list: FileList) => {
    const chosen = [...list].filter((f) => !SKIP.test(f.webkitRelativePath));
    if (chosen.length > 500 || chosen.reduce((n, f) => n + f.size, 0) > LIMIT) return void toast.error("That folder is over 500 files or 6 MB. Clone it with git in a setup command instead.");
    setReading(true);
    onChange(await Promise.all(chosen.map(async (f) => ({ path: `${workdir}/${f.webkitRelativePath.split("/").slice(1).join("/")}`, content: await encode(f), encoding: "base64" as const }))));
    setReading(false);
  };
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium" id="files-label">Files <span className="font-normal text-ink-3">(optional)</span></p>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden {...{ webkitdirectory: "" }} onChange={(e) => { if (e.target.files?.length) void take(e.target.files); e.target.value = ""; }} />
        <button type="button" className="pill-line" aria-describedby="files-label" disabled={reading} onClick={() => input.current?.click()}><FolderUp className="size-4" aria-hidden />{reading ? "Reading" : value.length ? "Choose another folder" : "Choose a folder"}</button>
        {value.length > 0 && <span className="inline-flex items-center gap-1 text-sm text-ink-2">{count(value.length, "file")}, {bytes(value.reduce((n, f) => n + (f.encoding === "base64" ? f.content.length * 0.75 : f.content.length), 0))}<button type="button" aria-label="Remove the files" className="grid size-10 place-items-center rounded-full hover:bg-surface-3" onClick={() => onChange([])}><X className="size-4" aria-hidden /></button></span>}
      </div>
      <p className="mt-1.5 text-[13px] text-ink-3">Copied into {workdir}. Folders named .git, node_modules and .venv, and files named .env, are left out.</p>
    </div>
  );
}

/** Everything a fork can start from, as `kind:id`. */
export function SourceField({ projectId, value, onChange, error, label = "Start from" }: { projectId: string | undefined; value: string; onChange: (v: string) => void; error?: string; label?: string }) {
  const { data } = useSources(projectId);
  const none = data && !data.templates.length && !data.environments.length && !data.checkpoints.length;
  return (
    <Field label={label} error={error} hint={none ? <>Nothing to start from yet. <Link href="/app/templates/new" className="underline underline-offset-2">Build a template</Link> first.</> : "Every machine begins with this exact memory and disk. An environment is captured first, while it keeps running."}>
      <Select required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>{data ? "Choose one" : "Loading"}</option>
        {!!data?.templates.length && <optgroup label="Templates">{data.templates.map((t) => <option key={t.id} value={t.id}>{t.name} v{t.ready_version}</option>)}</optgroup>}
        {!!data?.environments.length && <optgroup label="Running environments">{data.environments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
        {!!data?.checkpoints.length && <optgroup label="Checkpoints">{data.checkpoints.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
      </Select>
    </Field>
  );
}
const useSources = (projectId: string | undefined) => useQuery({
  queryKey: ["sources", projectId], enabled: Boolean(projectId),
  queryFn: async () => {
    const q = { project_id: projectId, limit: 100 };
    const [t, e, c] = await Promise.all([nivra.templates.list(q), nivra.environments.list(q), nivra.checkpoints.list(q)]);
    return { templates: t.data.filter((x) => x.ready_version), environments: e.data.filter((x) => x.status === "READY"), checkpoints: c.data.filter((x) => x.status === "READY" && x.origin !== "template") };
  },
});
export const sourceOf = (id: string): Source => (id.startsWith("tpl_") ? { template_id: id } : id.startsWith("env_") ? { environment_id: id } : { checkpoint_id: id });

export const TtlField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) =>
  <Field label="Remove it after" hint="So a forgotten machine doesn't keep running"><Select value={value} onChange={(e) => onChange(e.target.value)}><option value="60">1 hour</option><option value="480">8 hours</option><option value="1440">1 day</option><option value="10080">7 days</option><option value="">Never</option></Select></Field>;
