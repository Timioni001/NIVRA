import assert from "node:assert/strict";
import { test } from "node:test";
process.env.NIVRA_SECRET = Buffer.alloc(32, 7).toString("base64");
const { seal, unseal, hashPassword, checkPassword } = await import("../src/core/crypto.ts");
const { EXEC_STATES, canMove, rollup, sourcesOf } = await import("../src/core/states.ts");
const { toEgress } = await import("../src/virtax/adapter.ts");
const { readResult } = await import("../src/engine/collect.ts");
const s = await import("../src/api/schemas.ts");
const { parseDiff } = await import("../lib/diff.ts");
const { rule } = await import("../lib/parse.ts");

test("a sealed value opens only in its own context, and only untouched", () => {
  const sealed = seal("hunter2", "secret:a");
  assert.equal(unseal(sealed, "secret:a"), "hunter2");
  assert.ok(!sealed.includes("hunter2"));
  assert.throws(() => unseal(sealed, "secret:b"));
  const parts = sealed.split(".");
  parts[3] = Buffer.from("hunter3").toString("base64");
  assert.throws(() => unseal(parts.join("."), "secret:a"));
});

test("passwords are checked, and an unknown account is always refused", async () => {
  const hash = await hashPassword("correct horse");
  assert.equal(await checkPassword("correct horse", hash), true);
  assert.equal(await checkPassword("wrong", hash), false);
  assert.equal(await checkPassword("correct horse", undefined), false);
});

test("the lifecycle only moves forward, and a branch ends once", () => {
  assert.ok(canMove("RUNNING", "CHECKPOINTING"));
  assert.ok(!canMove("COMPLETED", "FAILED"));
  assert.ok(!canMove("CANCELLED", "RUNNING"));
  assert.deepEqual(sourcesOf("CLEANED"), ["CLEANING"]);
  for (const end of ["COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"] as const) assert.deepEqual(EXEC_STATES.filter((t) => canMove(end, t)), ["CLEANING"]);
});

test("an execution says what its branches say", () => {
  const b = (status: string, outcome: string | null = null) => ({ status, outcome }) as Parameters<typeof rollup>[0][number];
  assert.equal(rollup([b("QUEUED"), b("QUEUED")]), "QUEUED");
  assert.equal(rollup([b("CLEANED", "COMPLETED"), b("QUEUED")]), "RUNNING");
  assert.equal(rollup([b("CLEANED", "COMPLETED"), b("CLEANING", "FAILED")]), "FAILED");
  assert.equal(rollup([b("CLEANED", "COMPLETED")]), "COMPLETED");
});

test("an allowlist ends in a deny, because Virtax lets out what no rule matches", () => {
  assert.equal(toEgress({ mode: "none", rules: [] }), false);
  assert.equal(toEgress({ mode: "open", rules: [] }), true);
  assert.equal(toEgress({ mode: "allowlist", rules: [] }), false);
  const rules = toEgress({ mode: "allowlist", rules: [{ action: "allow", to: "203.0.113.0/24" }] }) as { action: string; to: string }[];
  assert.deepEqual(rules.map((r) => `${r.action} ${r.to}`), ["allow 203.0.113.0/24", "deny 0.0.0.0/0", "deny ::/0"]);
});

test("a result file from a guest is taken field by field", () => {
  const read = (v: unknown) => readResult(Buffer.from(typeof v === "string" ? v : JSON.stringify(v)));
  assert.equal(read("not json"), undefined);
  assert.equal(read([1]), undefined);
  assert.deepEqual(read({ summary: "Done", extra: 1, tests: { passed: 2, failed: 1 }, metrics: [{ name: "Time", after: 3 }, { name: "No number", after: "3" }] }), { summary: "Done", tests: { passed: 2, failed: 1, total: 3 }, metrics: [{ name: "Time", after: 3, unit: "" }] });
});

test("requests are checked at the edge", () => {
  const prj = `prj_${"a".repeat(25)}`;
  const env = (more: object) => s.createEnvironment.safeParse({ project_id: prj, name: "x", ...more }).success;
  assert.ok(env({ image: "docker.io/library/busybox:1.37" }));
  assert.ok(!env({}), "a source is needed");
  assert.ok(!env({ image: "x", workdir: "/a/../etc" }));
  assert.ok(!env({ image: "x; rm -rf /" }));
  assert.ok(!env({ image: "x", env: { NIVRA_TASK_FILE: "x" } }), "NIVRA's own names are reserved");
  assert.ok(!s.createPolicy.safeParse({ project_id: prj, name: "x", mode: "allowlist", rules: [{ action: "allow", to: "example.com" }] }).success);
  assert.ok(!s.setConnection.safeParse({ endpoint: "http://api.example.com", api_key: "long enough" }).success, "keys never go over plain HTTP to a public name");
});

test("a patch is read into files and lines, and a rule into its parts", () => {
  const files = parseDiff("diff -ruN a/x.py b/x.py\n--- a/x.py\t2026\n+++ b/x.py\t2026\n@@ -1,2 +1,2 @@\n same\n-old\n+new\n");
  assert.equal(files.length, 1);
  assert.equal(files[0]!.added, 1);
  assert.equal(files[0]!.removed, 1);
  assert.deepEqual(rule("203.0.113.0/24 tcp 443,8443"), { to: "203.0.113.0/24", protocol: "tcp", ports: [443, 8443] });
  assert.equal(rule("example.com"), undefined);
});
