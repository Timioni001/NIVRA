#!/usr/bin/env node
import { chmod, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { Nivra, NivraError, type BranchInput, type CreateExecution, type ExecutionDetail, type FileInput, type Source } from "@nivra/sdk";

const HELP = `nivra: fork prepared machines and run work in them

  nivra login [--url URL]                          save this computer's API key
  nivra project create NAME [--description TEXT]
  nivra project list
  nivra template create NAME (--image IMAGE | --environment ID) [--cpus N] [--memory MB] [--upload DIR] [--setup CMD]...
  nivra template list
  nivra environment create NAME (--image IMAGE | --template ID | --checkpoint ID) [--cpus N] [--memory MB] [--upload DIR] [--setup CMD]...
  nivra environment list
  nivra environment inspect ID
  nivra environment exec ID -- COMMAND
  nivra environment destroy ID
  nivra fork create NAME (--checkpoint ID | --environment ID | --template ID) [--count N]
  nivra execution submit (--file spec.json | --name NAME (--template ID | --checkpoint ID | --environment ID) --branch 'NAME=COMMAND'...) [--follow]
  nivra execution list
  nivra execution inspect ID
  nivra execution logs ID [--branch A] [--follow]
  nivra execution cancel ID [--branch A]
  nivra checkpoint create ENVIRONMENT_ID --name NAME
  nivra checkpoint list
  nivra artifacts list EXECUTION_ID
  nivra artifacts download EXECUTION_ID [--out DIR]

  --project ID   the project to work in; saved by project create and by the first use
  --json         print the API's answer as JSON
  --wait         wait until what was asked for is ready

The key and address also come from NIVRA_API_KEY and NIVRA_URL.
Exit codes: 0 done, 1 failed, 2 wrong usage, 3 the work itself failed.`;

const CONFIG = path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config"), "nivra", "config.json");
interface Config { url?: string; api_key?: string; project_id?: string }

class Usage extends Error {}

const { values: flags, positionals: words } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" }, json: { type: "boolean" }, wait: { type: "boolean" }, follow: { type: "boolean", short: "f" }, url: { type: "string" }, project: { type: "string" }, name: { type: "string" }, description: { type: "string" },
        image: { type: "string" }, template: { type: "string" }, checkpoint: { type: "string" }, environment: { type: "string" }, cpus: { type: "string" }, memory: { type: "string" }, upload: { type: "string" }, workdir: { type: "string" },
        setup: { type: "string", multiple: true }, env: { type: "string", multiple: true }, count: { type: "string" }, file: { type: "string" }, branch: { type: "string", multiple: true }, timeout: { type: "string" }, out: { type: "string" },
      },
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\nRun nivra --help to see every command.\n`);
    process.exit(2);
  }
})();

const config: Config = await readFile(CONFIG, "utf8").then((t) => JSON.parse(t) as Config, () => ({}));
async function saveConfig(next: Config): Promise<void> {
  await mkdir(path.dirname(CONFIG), { recursive: true, mode: 0o700 });
  await writeFile(CONFIG, `${JSON.stringify({ ...config, ...next }, null, 2)}\n`, { mode: 0o600 });
  await chmod(CONFIG, 0o600);
}

let made: Nivra | undefined;
const api = (): Nivra => {
  const apiKey = process.env.NIVRA_API_KEY ?? config.api_key;
  if (!apiKey) throw new Usage("You aren't signed in. Run nivra login first.");
  return (made ??= new Nivra({ url: flags.url ?? process.env.NIVRA_URL ?? config.url ?? "http://localhost:3000", apiKey }));
};

const need = (value: string | undefined, what: string): string => { if (!value) throw new Usage(`Give ${what}.`); return value; };
const number = (v: string | undefined, what: string) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isInteger(n)) throw new Usage(`${what} must be a whole number.`); return n; };

async function projectId(): Promise<string> {
  const known = flags.project ?? process.env.NIVRA_PROJECT ?? config.project_id;
  if (known) return known;
  const { data } = await api().projects.list();
  const open = data.filter((p) => !p.archived_at);
  if (open.length !== 1) throw new Usage(open.length ? `You have ${open.length} projects. Choose one with --project ID.` : "You have no project yet. Run nivra project create NAME first.");
  await saveConfig({ project_id: open[0]!.id });
  return open[0]!.id;
}

function source(): Source | undefined {
  if (flags.template) return { template_id: flags.template };
  if (flags.checkpoint) return { checkpoint_id: flags.checkpoint };
  if (flags.environment) return { environment_id: flags.environment };
  return undefined;
}
const envOf = () => Object.fromEntries((flags.env ?? []).map((pair) => { const at = pair.indexOf("="); if (at < 1) throw new Usage("Write --env as NAME=VALUE."); return [pair.slice(0, at), pair.slice(at + 1)]; }));

const SKIP = new Set([".git", "node_modules", "__pycache__", ".venv", ".env"]);
async function upload(dir: string, to: string): Promise<FileInput[]> {
  const out: FileInput[] = [];
  const walk = async (at: string): Promise<void> => {
    for (const e of await readdir(path.join(dir, at), { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const rel = path.posix.join(at, e.name);
      if (e.isDirectory()) await walk(rel);
      else if (e.isFile()) out.push({ path: path.posix.join(to, rel), content: (await readFile(path.join(dir, rel))).toString("base64"), encoding: "base64", mode: (await stat(path.join(dir, rel))).mode & 0o777 });
    }
  };
  await walk("");
  return out;
}

const print = (text: string) => process.stdout.write(`${text}\n`);
function show(value: unknown, text: () => string): void { print(flags.json ? JSON.stringify(value, null, 2) : text()); }
function table(head: string[], rows: (string | number | null | undefined)[][], empty: string): string {
  if (!rows.length) return empty;
  const cells = [head, ...rows.map((r) => r.map((c) => String(c ?? "-")))];
  const width = head.map((_, i) => Math.max(...cells.map((r) => r[i]!.length)));
  return cells.map((r) => r.map((c, i) => c.padEnd(width[i]!)).join("  ").trimEnd()).join("\n");
}
const secs = (ms: number | undefined) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)} s`);
const lower = (s: string | null | undefined) => (s ?? "-").toLowerCase().replaceAll("_", " ");

async function until<X>(read: () => Promise<X>, done: (x: X) => boolean): Promise<X> {
  for (;;) { const x = await read(); if (done(x)) return x; await new Promise((r) => setTimeout(r, 1000)); }
}

const branchTable = (e: ExecutionDetail) => table(["BRANCH", "NAME", "OUTCOME", "FORK", "RUN", "TESTS", "SUMMARY"], e.branches.map((b) => [b.label, b.name, lower(b.outcome ?? b.status), secs(b.timings.fork_ms), secs(b.timings.run_ms), b.result?.tests ? `${b.result.tests.passed}/${b.result.tests.total}` : "-", b.result?.summary ?? b.error ?? "-"]), "No branches.");

async function followExecution(id: string, only?: string[]): Promise<ExecutionDetail> {
  const e = await api().executions.get(id);
  const chosen = e.branches.filter((b) => !only?.length || only.includes(b.label));
  if (!chosen.length) throw new Usage(`This execution has branches ${e.branches.map((b) => b.label).join(", ")}.`);
  await Promise.all(chosen.map(async (b) => { for await (const l of api().branches.follow(b.id)) (l.stream === "stderr" ? process.stderr : process.stdout).write(`${chosen.length > 1 ? `${b.label} | ` : ""}${l.line}\n`); }));
  return api().executions.get(id);
}

async function answerSecret(question: string): Promise<string> {
  if (!process.stdin.isTTY) { let text = ""; for await (const c of process.stdin) text += c; return text.trim(); }
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  let text = "";
  for await (const chunk of process.stdin) {
    for (const c of String(chunk)) {
      if (c === "\u0003") process.exit(130);
      if (c === "\r" || c === "\n") { process.stdin.setRawMode(false); process.stdout.write("\n"); return text.trim(); }
      text = c === "\u007f" ? text.slice(0, -1) : text + c;
    }
  }
  return text.trim();
}

const commands: Record<string, (arg: string | undefined, rest: string[]) => Promise<void>> = {
  async login() {
    let url = flags.url ?? process.env.NIVRA_URL ?? config.url;
    if (!url && process.stdin.isTTY) { const rl = createInterface({ input: process.stdin, output: process.stdout }); url = (await rl.question("NIVRA address [http://localhost:3000]: ")).trim(); rl.close(); }
    url ||= "http://localhost:3000";
    const api_key = process.env.NIVRA_API_KEY ?? (await answerSecret("API key (Settings, API keys): "));
    const me = await new Nivra({ url, apiKey: api_key }).me();
    await saveConfig({ url, api_key, ...(me.project_id ? { project_id: me.project_id } : { project_id: undefined }) });
    print(`Signed in to ${me.organization.name} as ${me.user.name} (${me.role}). Saved in ${CONFIG}.`);
  },
  async "project create"(name) {
    const p = await api().projects.create({ name: need(name, "a project name"), description: flags.description });
    await saveConfig({ project_id: p.id });
    show(p, () => `Created ${p.name} (${p.id}). Later commands use it.`);
  },
  async "project list"() { const r = await api().projects.list(); show(r, () => table(["ID", "NAME", "ENVIRONMENTS", "EXECUTIONS"], r.data.map((p) => [p.id, p.name, p.environments, p.executions]), "No projects yet. Run nivra project create NAME.")); },
  async "template create"(name) {
    const workdir = flags.workdir ?? "/workspace";
    let t = await api().templates.create({
      project_id: await projectId(), name: need(name, "a template name"), description: flags.description, environment_id: flags.environment, image: flags.image, workdir,
      ...(flags.environment ? {} : { cpus: number(flags.cpus, "--cpus"), memory_mb: number(flags.memory, "--memory"), env: envOf(), setup: flags.setup, files: flags.upload ? await upload(flags.upload, workdir) : undefined }),
    });
    if (flags.wait) t = await until(() => api().templates.get(t.id), (x) => ["READY", "FAILED"].includes(x.versions[0]!.status));
    const v = t.versions[0]!;
    show(t, () => `${t.name} v${v.version} is ${lower(v.status)} (${t.id})${v.error ? `\n${v.error}` : ""}`);
    if (v.status === "FAILED") process.exitCode = 3;
  },
  async "template list"() { const r = await api().templates.list({ limit: 100, project_id: await projectId() }); show(r, () => table(["ID", "NAME", "VERSION", "STATUS", "IMAGE"], r.data.map((t) => [t.id, t.name, t.version, lower(t.status), t.base_image]), "No templates yet.")); },
  async "environment create"(name) {
    const workdir = flags.workdir ?? "/workspace";
    let e = await api().environments.create({ project_id: await projectId(), name: need(name, "an environment name"), image: flags.image, template_id: flags.template, checkpoint_id: flags.checkpoint, cpus: number(flags.cpus, "--cpus"), memory_mb: number(flags.memory, "--memory"), workdir, env: envOf(), setup: flags.setup, files: flags.upload ? await upload(flags.upload, workdir) : undefined });
    if (flags.wait) e = await until(() => api().environments.get(e.id), (x) => ["READY", "FAILED"].includes(x.status));
    show(e, () => `${e.name} is ${lower(e.status)} (${e.id})${e.error ? `\n${e.error}` : ""}`);
    if (e.status === "FAILED") process.exitCode = 3;
  },
  async "environment list"() { const r = await api().environments.list({ limit: 100, project_id: await projectId() }); show(r, () => table(["ID", "NAME", "STATUS", "CPU", "MEMORY", "IMAGE"], r.data.map((e) => [e.id, e.name, lower(e.status), e.cpus, `${e.memory_mb} MB`, e.image]), "No environments yet.")); },
  async "environment inspect"(id) {
    const e = await api().environments.get(need(id, "an environment id"));
    show(e, () => [`${e.name} (${e.id})`, `Status      ${lower(e.status)}${e.error ? `: ${e.error}` : ""}`, `Image       ${e.image}`, `Size        ${e.cpus} CPU, ${e.memory_mb} MB`, `Machine     ${e.machine_ref ?? "-"}`, `Network     ${e.network_policy_name ?? "no way out"}`,
      `Timings     ${Object.entries(e.timings).map(([k, v]) => `${k.replace("_ms", "")} ${secs(v)}`).join(", ") || "-"}`, `Machine time ${Math.round(e.machine_seconds ?? 0)} s`, "", ...e.events.slice(0, 10).map((v) => `${v.at}  ${v.message}`)].join("\n"));
  },
  async "environment exec"(id, rest) {
    const r = await api().environments.exec(need(id, "an environment id"), need(rest.join(" "), "a command after --"), number(flags.timeout, "--timeout"));
    if (flags.json) print(JSON.stringify(r, null, 2)); else { process.stdout.write(r.stdout); process.stderr.write(r.stderr); }
    process.exitCode = r.exit_code;
  },
  async "environment destroy"(id) {
    let e = await api().environments.destroy(need(id, "an environment id"));
    if (flags.wait) e = await until(() => api().environments.get(e.id), (x) => x.status === "DELETED");
    show(e, () => `${e.name} is ${lower(e.status)}.`);
  },
  async "fork create"(name) {
    const from = source();
    if (!from) throw new Usage("Say what to fork with --checkpoint, --environment or --template.");
    let f = await api().forks.create({ project_id: await projectId(), name: need(name, "a name for the fork"), source: from, count: number(flags.count, "--count") });
    if (flags.wait) f = await until(() => api().forks.get(f.id), (x) => x.environments.every((e) => ["READY", "FAILED"].includes(e.status)));
    show(f, () => `${f.name} (${f.id})\n${table(["ID", "NAME", "STATUS", "MACHINE"], f.environments.map((e) => [e.id, e.name, lower(e.status), secs(e.timings.machine_ms)]), "")}`);
  },
  async "execution submit"() {
    let spec: CreateExecution;
    if (flags.file) {
      const raw = JSON.parse(await readFile(flags.file, "utf8")) as Partial<CreateExecution>;
      spec = { ...raw, project_id: raw.project_id ?? (await projectId()), source: source() ?? raw.source } as CreateExecution;
    } else {
      const from = source();
      if (!from) throw new Usage("Say where to start from with --template, --checkpoint or --environment, or give --file.");
      const branches: BranchInput[] = (flags.branch ?? []).map((b) => { const at = b.indexOf("="); if (at < 1) throw new Usage("Write --branch as 'NAME=COMMAND'."); return { name: b.slice(0, at), agent: { kind: "command", command: b.slice(at + 1) }, timeout_s: number(flags.timeout, "--timeout") }; });
      spec = { project_id: await projectId(), name: need(flags.name, "--name"), source: from, branches, env: envOf() };
    }
    let e = await api().executions.submit(spec);
    if (!flags.json) print(`Submitted ${e.name} (${e.id}) with ${e.branches.length} branches.`);
    if (flags.follow) e = await followExecution(e.id);
    else if (flags.wait) e = await api().executions.wait(e.id);
    if (flags.json || flags.follow || flags.wait) show(e, () => `\n${branchTable(e)}`);
    if (e.branches.some((b) => b.outcome && b.outcome !== "COMPLETED")) process.exitCode = 3;
  },
  async "execution list"() { const r = await api().executions.list({ limit: 50, project_id: await projectId() }); show(r, () => table(["ID", "NAME", "STATUS", "BRANCHES", "CREATED"], r.data.map((e) => [e.id, e.name, lower(e.status), e.branches.length, e.created_at]), "No executions yet.")); },
  async "execution inspect"(id) { const e = await api().executions.get(need(id, "an execution id")); show(e, () => `${e.name} is ${lower(e.status)}, from ${e.source_label}\n\n${branchTable(e)}`); },
  async "execution logs"(id) {
    const eid = need(id, "an execution id");
    if (flags.follow) return void (await followExecution(eid, flags.branch));
    const e = await api().executions.get(eid);
    for (const b of e.branches.filter((x) => !flags.branch?.length || flags.branch.includes(x.label))) {
      for (let after = 0; ; ) {
        const r = await api().branches.logs(b.id, { after, limit: 2000 });
        for (const l of r.lines) (l.stream === "stderr" ? process.stderr : process.stdout).write(`${e.branches.length > 1 && flags.branch?.length !== 1 ? `${b.label} | ` : ""}${l.line}\n`);
        if (!r.lines.length) break;
        after = r.next;
      }
    }
  },
  async "execution cancel"(id) {
    const e = await api().executions.get(need(id, "an execution id"));
    if (!flags.branch?.length) await api().executions.cancel(e.id);
    else for (const label of flags.branch) { const b = e.branches.find((x) => x.label === label); if (!b) throw new Usage(`There is no branch ${label}.`); await api().branches.cancel(b.id); }
    print(`Asked to cancel ${flags.branch?.length ? `branch ${flags.branch.join(", ")} of ` : ""}${e.name}.`);
  },
  async "checkpoint create"(id) {
    let c = await api().checkpoints.create({ environment_id: need(id, "an environment id"), name: need(flags.name, "--name") });
    if (flags.wait) c = await until(() => api().checkpoints.get(c.id), (x) => x.status !== "CAPTURING");
    show(c, () => `${c.name} is ${lower(c.status)} (${c.id})${c.timings.capture_ms ? `, captured in ${secs(c.timings.capture_ms)}` : ""}${c.error ? `\n${c.error}` : ""}`);
    if (c.status === "FAILED") process.exitCode = 3;
  },
  async "checkpoint list"() { const r = await api().checkpoints.list({ limit: 100, project_id: await projectId() }); show(r, () => table(["ID", "NAME", "FROM", "STATUS", "CAPTURE"], r.data.map((c) => [c.id, c.name, c.origin, lower(c.status), secs(c.timings.capture_ms)]), "No checkpoints yet.")); },
  async "artifacts list"(id) { const r = await api().artifacts.list({ execution_id: need(id, "an execution id"), limit: 100 }); show(r, () => table(["ID", "BRANCH", "PATH", "KIND", "BYTES"], r.data.map((a) => [a.id, a.branch_label, a.path, a.kind, a.size]), "No artifacts yet.")); },
  async "artifacts download"(id) {
    const root = path.resolve(flags.out ?? ".");
    let cursor: string | undefined;
    let n = 0;
    do {
      const r = await api().artifacts.list({ execution_id: need(id, "an execution id"), limit: 100, cursor });
      for (const a of r.data) {
        const to = path.resolve(root, a.branch_label, `${a.attempt}`, a.path);
        // The name was chosen inside a guest, so it may not lead out of the folder.
        if (!to.startsWith(`${root}${path.sep}`)) continue;
        await mkdir(path.dirname(to), { recursive: true });
        await writeFile(to, await api().artifacts.download(a.id));
        n++;
      }
      cursor = r.next_cursor ?? undefined;
    } while (cursor);
    print(`Saved ${n} files in ${root}.`);
  },
};

const two = words.slice(0, 2).join(" ").replace(/^env /, "environment ").replace(/^artifact /, "artifacts ");
const run = commands[two] ?? commands[words[0] ?? ""];
if (flags.help || !words.length) print(HELP);
else if (!run) { process.stderr.write(`There is no command "${words.slice(0, 2).join(" ")}". Run nivra --help to see every command.\n`); process.exitCode = 2; }
else {
  try {
    await run(commands[two] ? words[2] : words[1], words.slice(3));
  } catch (error) {
    if (error instanceof Usage) { process.stderr.write(`${error.message}\n`); process.exitCode = 2; }
    else if (error instanceof NivraError) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
    else throw error;
  }
}
