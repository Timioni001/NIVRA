import { isIP } from "node:net";
import { z } from "zod";

const name = z.string().trim().min(1, "Give it a name").max(60, "Keep the name under 60 characters");
const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[0-9a-z]{25}$`), `This must be an id that starts with ${prefix}_`);
const image = z.string().trim().min(1).max(300).regex(/^[a-zA-Z0-9][a-zA-Z0-9._\-/:@]*$/, "Use an image reference such as docker.io/library/python:3.13-slim");
const absPath = z.string().min(1).max(400).refine((p) => p.startsWith("/") && !p.split("/").includes("..") && !p.includes("\0"), "Use an absolute path without ..");
const envName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,99}$/, "Variable names use letters, digits and underscores");
const env = z.record(envName, z.string().max(8192)).refine((e) => Object.keys(e).length <= 64, "At most 64 variables")
  .refine((e) => !Object.keys(e).some((k) => k.startsWith("NIVRA_")), "Names that start with NIVRA_ are reserved");
const command = z.string().trim().min(1, "Give a command").max(20_000);
const cpus = z.number().int().min(1).max(32);
const memory = z.number().int().min(128).max(131_072).multipleOf(128, "Memory comes in steps of 128 MB");

const cidr = z.string().refine((v) => {
  const [ip, bits, more] = v.split("/");
  const family = isIP(ip ?? "");
  if (!family || more !== undefined) return false;
  return bits === undefined || (/^\d{1,3}$/.test(bits) && Number(bits) <= (family === 4 ? 32 : 128));
}, "Use an address block such as 203.0.113.0/24");

export const egressRule = z.object({
  action: z.enum(["allow", "deny"]), to: cidr, protocol: z.enum(["tcp", "udp", "icmp"]).optional(), ports: z.array(z.number().int().min(1).max(65535)).max(15).optional(),
}).refine((r) => !r.ports?.length || r.protocol === "tcp" || r.protocol === "udp", "Ports need the protocol tcp or udp");

export const signUp = z.object({ email: z.email("Enter a valid email address").max(200).toLowerCase(), name, password: z.string().min(10, "Use at least 10 characters").max(200), organization: name.optional(), invitation: z.string().max(200).optional() });
export const signIn = z.object({ email: z.string().max(200).toLowerCase(), password: z.string().max(200) });
export const switchOrg = z.object({ org_id: id("org") });

export const createProject = z.object({ name, description: z.string().trim().max(500).default("") });
export const updateProject = z.object({ name: name.optional(), description: z.string().trim().max(500).optional(), archived: z.boolean().optional() });
export const setSecret = z.object({ value: z.string().min(1).max(16_384) });
export const secretName = envName;

export const createPolicy = z.object({ project_id: id("prj"), name, mode: z.enum(["none", "allowlist", "open"]), rules: z.array(egressRule).max(24).default([]) })
  .refine((p) => p.mode !== "allowlist" || p.rules.some((r) => r.action === "allow"), "An allowlist needs at least one allow rule")
  .refine((p) => p.rules.reduce((n, r) => n + Math.max(1, r.ports?.length ?? 0), 0) <= 30, "Virtax takes at most 32 rules per machine, counted per port, and NIVRA adds two");

const file = z.object({ path: absPath, content: z.string().max(1_000_000), encoding: z.enum(["utf8", "base64"]).default("utf8"), mode: z.number().int().min(0).max(0o777).default(0o644) });
export const files = z.array(file).max(500).refine((all) => all.reduce((n, f) => n + f.content.length, 0) <= 8_000_000, "Files may hold 8 MB in all");

export const createEnvironment = z.object({
  project_id: id("prj"), name, image: image.optional(), template_id: id("tpl").optional(), checkpoint_id: id("cpt").optional(),
  cpus: cpus.optional(), memory_mb: memory.optional(), workdir: absPath.default("/workspace"), env: env.default({}), setup: z.array(command).max(50).default([]), files: files.default([]),
  network_policy_id: id("pol").nullish(), ttl_minutes: z.number().int().min(5).max(43_200).optional(),
}).refine((e) => [e.image, e.template_id, e.checkpoint_id].filter(Boolean).length === 1, "Start from exactly one of image, template_id or checkpoint_id")
  .refine((e) => e.image || (!e.cpus && !e.memory_mb), "A machine made from a point keeps the point's processors and memory");
export const execInEnvironment = z.object({ command, timeout_s: z.number().int().min(1).max(120).default(30) });
export const setEnvironmentPolicy = z.object({ network_policy_id: id("pol").nullable() });

export const createTemplate = z.object({
  project_id: id("prj"), name, description: z.string().trim().max(500).default(""), environment_id: id("env").optional(), image: image.optional(),
  cpus: cpus.default(1), memory_mb: memory.default(512), workdir: absPath.default("/workspace"), env: env.default({}), setup: z.array(command).max(50).default([]), files: files.default([]), network_policy_id: id("pol").nullish(),
}).refine((t) => Boolean(t.environment_id) !== Boolean(t.image), "Build from exactly one of image or environment_id");

export const agent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("command"), command }),
  z.object({ kind: z.literal("external"), command, task_format: z.enum(["text", "json"]).default("text") }),
  z.object({ kind: z.literal("demo"), playbook: z.enum(["algorithm", "memory", "database", "profile"]) }),
  z.object({ kind: z.literal("model"), provider_id: id("mdl"), max_steps: z.number().int().min(1).max(100).default(25), check: z.string().max(4000).optional() }),
]);

const branch = z.object({
  name, task: z.string().max(20_000).default(""), agent, timeout_s: z.number().int().min(5).max(86_400).default(900), max_attempts: z.number().int().min(1).max(5).default(1),
  checkpoint: z.enum(["never", "success", "always"]).default("never"), network_policy_id: id("pol").nullish(),
}).refine((b) => b.agent.kind !== "model" && b.agent.kind !== "external" || b.task.trim().length > 0, "Describe the task for the agent");

const source = z.union([z.object({ template_id: id("tpl"), version: z.number().int().min(1).optional() }), z.object({ environment_id: id("env") }), z.object({ checkpoint_id: id("cpt") })]);

export const createExecution = z.object({
  project_id: id("prj"), name, source, branches: z.array(branch).min(1, "Add at least one branch").max(26), env: env.default({}), secrets: z.array(envName).max(32).default([]),
  workdir: absPath.optional(), collect_patch: z.boolean().default(true), artifact_paths: z.array(absPath).max(20).default([]),
});
export const createFork = z.object({ project_id: id("prj"), name, source, count: z.number().int().min(1).max(26).default(1), network_policy_id: id("pol").nullish(), ttl_minutes: z.number().int().min(5).max(43_200).optional() });
export const createCheckpoint = z.object({ environment_id: id("env"), name });

export const createKey = z.object({ name, role: z.enum(["admin", "developer", "viewer"]).default("developer"), project_id: id("prj").nullish(), expires_in_days: z.number().int().min(1).max(365).nullish() });
export const invite = z.object({ email: z.email("Enter a valid email address").toLowerCase(), role: z.enum(["admin", "developer", "viewer"]).default("developer") });
export const setRole = z.object({ role: z.enum(["owner", "admin", "developer", "viewer"]) });
export const setConnection = z.object({
  endpoint: z.string().trim().max(300).refine((v) => /^https:\/\/[a-zA-Z0-9.-]+$/.test(v) || /^[a-zA-Z0-9.-]+$/.test(v), "Use https://api.example.com, or a bare address for a cluster on your own network. Leave out ports and paths."),
  api_key: z.string().trim().min(8, "Paste the key from vx key create").max(500),
});
export const setQuotas = z.object({ max_machines: z.number().int().min(1).max(10_000), max_cpus: z.number().int().min(1).max(100_000), max_memory_mb: z.number().int().min(128).max(100_000_000), max_timeout_s: z.number().int().min(60).max(86_400) });
export const createProvider = z.object({ name, kind: z.enum(["anthropic", "openai-compatible"]), base_url: z.url("Enter a full address such as https://api.example.com").refine((u) => u.startsWith("https://"), "The address must use https"), model: z.string().trim().min(1).max(200), api_key: z.string().trim().min(8).max(500) });

export const page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), cursor: z.string().max(200).optional(), project_id: id("prj").optional() });
export const logQuery = z.object({ after: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(2000).default(500), wait: z.coerce.number().int().min(0).max(25).default(0) });

export type AgentSpec = z.infer<typeof agent>;
export type FileSpec = z.infer<typeof file>;
export type CreateEnvironment = z.infer<typeof createEnvironment>;
export type CreateTemplate = z.infer<typeof createTemplate>;
export type CreateExecution = z.infer<typeof createExecution>;
export type CreateFork = z.infer<typeof createFork>;
