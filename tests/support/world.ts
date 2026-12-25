/** A database of its own for each test file, people to act as, and the API without a server in front of it. */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import postgres from "postgres";
import { SimulatedVirtax } from "./simulated.ts";

const base = process.env.TEST_DATABASE_URL ?? "postgres://nivra:nivra@127.0.0.1:5432/nivra_test";
const name = `nivra_test_${process.pid}_${randomBytes(3).toString("hex")}`;
const admin = postgres(base, { max: 1, onnotice: () => {} });
await admin.unsafe(`create database ${name}`);
const url = new URL(base);
url.pathname = `/${name}`;
const files = await mkdtemp(path.join(tmpdir(), "nivra-artifacts-"));
Object.assign(process.env, { DATABASE_URL: url.href, NIVRA_SECRET: randomBytes(32).toString("base64"), NIVRA_URL: "http://nivra.test", NIVRA_ARTIFACT_STORE: "fs", NIVRA_ARTIFACT_DIR: files, NIVRA_LOG_LEVEL: process.env.NIVRA_LOG_LEVEL ?? "silent", VIRTAX_API: "simulated", VIRTAX_API_KEY: "simulated", NIVRA_SIGNUPS: "open" });

const { db, closeDb } = await import("../../src/db/index.ts");
const { migrate } = await import("../../src/db/migrate.ts");
const { handle } = await import("../../src/api/router.ts");
const { provide } = await import("../../src/control/cluster.ts");
const { seal } = await import("../../src/core/crypto.ts");
const { Worker } = await import("../../src/engine/worker.ts");
export { db };
await migrate();

export const sim = new SimulatedVirtax();
provide("simulated", "simulated", sim);

type WorkerOptions = NonNullable<ConstructorParameters<typeof Worker>[0]>;
const workers = new Set<InstanceType<typeof Worker>>();
/** A worker that polls fast. The reconciler runs only when a test asks. */
export function worker(options: WorkerOptions = {}): InstanceType<typeof Worker> {
  const w = new Worker({ pollMs: 20, leaseMs: 1500, reconcileMs: 3_600_000, ...options });
  workers.add(w);
  w.start();
  return w;
}

after(async () => {
  for (const w of workers) await w.stop();
  await sim.close();
  await closeDb();
  await admin.unsafe(`drop database ${name} with (force)`);
  await admin.end();
  await rm(files, { recursive: true, force: true });
});

export interface Answer { status: number; body: any; headers: Headers }
export type Call = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Answer>;

async function send(method: string, path: string, body: unknown, headers: Record<string, string>): Promise<Answer> {
  const res = await handle(new Request(`http://nivra.test/api/v1${path}`, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const text = await res.text();
  return { status: res.status, body: res.headers.get("content-type")?.startsWith("application/json") && text ? JSON.parse(text) : text, headers: res.headers };
}
export const anyone: Call = (method, path, body, headers = {}) => send(method, path, body, { origin: "http://nivra.test", ...headers });
export const withKey = (key: string): Call => (method, path, body, headers = {}) => send(method, path, body, { authorization: `Bearer ${key}`, ...headers });
const withCookie = (cookie: string): Call => (method, path, body, headers = {}) => send(method, path, body, { origin: "http://nivra.test", cookie, ...headers });

let people = 0;
export async function person(more: Record<string, unknown> = {}): Promise<{ call: Call; email: string; cookie: string }> {
  const email = `person${++people}@example.com`;
  const r = await anyone("POST", "/auth/sign-up", { email, name: `Person ${people}`, password: "correct horse battery", ...more });
  if (r.status >= 300) throw new Error(JSON.stringify(r.body));
  const cookie = r.headers.get("set-cookie")!.split(";")[0]!;
  return { call: withCookie(cookie), email, cookie };
}

export async function until<T>(what: string, look: () => Promise<T | undefined | false>, ms = 20_000): Promise<T> {
  for (const end = Date.now() + ms; ; ) {
    const v = await look();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Waited too long for ${what}. ${JSON.stringify(await db()`select b.label, b.status, b.outcome, b.error, b.timings, j.type, j.status as job, j.attempts, j.last_error from execution_branches b left join jobs j on j.subject_id = b.id order by b.created_at desc limit 8`)}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Gives the person's organization a cluster connection of its own, which lets it set its limits. */
export async function connect(call: Call): Promise<void> {
  const org = (await call("GET", "/me")).body.organization.id as string;
  await db()`insert into virtax_connections (org_id, endpoint, api_key_enc) values (${org}, 'simulated', ${seal("simulated", `virtax:${org}`)})`;
}

/** A project with a ready template whose workspace holds note.txt. */
export async function prepared(call: Call, more: Record<string, unknown> = {}): Promise<{ project: string; template: string }> {
  const project = (await call("POST", "/projects", { name: "Project" })).body.id as string;
  const made = await call("POST", "/templates", { project_id: project, name: "base", image: "docker.io/library/busybox:1.37", memory_mb: 256, files: [{ path: "/workspace/note.txt", content: "first\n" }], setup: ["echo ready > /workspace/setup.txt"], ...more });
  if (made.status !== 202) throw new Error(JSON.stringify(made.body));
  await until("the template", async () => {
    const v = (await call("GET", `/templates/${made.body.id}`)).body.versions[0];
    if (v.status === "FAILED") throw new Error(v.error);
    return v.status === "READY";
  });
  return { project, template: made.body.id };
}
export const settled = (call: Call, id: string, ms?: number) => until("the execution", async () => { const e = (await call("GET", `/executions/${id}`)).body; return e.branches.every((b: { status: string }) => b.status === "CLEANED") && e; }, ms);
export const command = (text: string) => ({ kind: "command", command: text });
