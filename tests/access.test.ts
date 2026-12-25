import assert from "node:assert/strict";
import { test } from "node:test";
import { anyone, connect, db, person, withKey, worker, prepared, settled, command } from "./support/world.ts";

test("nothing is served without signing in, and health is public", async () => {
  assert.equal((await anyone("GET", "/health")).status, 200);
  for (const path of ["/me", "/projects", "/executions", "/overview", "/audit-events"]) assert.equal((await anyone("GET", path)).status, 401, path);
  assert.equal((await withKey("nvk_wrong")("GET", "/projects")).status, 401);
  assert.equal((await anyone("GET", "/nowhere")).status, 404);
  assert.equal((await anyone("DELETE", "/projects")).status, 405);
});

test("sign-up, sign-in and sign-out", async () => {
  const p = await person();
  assert.match(p.cookie, /^nivra_session=nvs_/);
  assert.equal((await anyone("POST", "/auth/sign-up", { email: p.email, name: "Again", password: "correct horse battery" })).status, 409);
  assert.equal((await anyone("POST", "/auth/sign-in", { email: p.email, password: "wrong" })).status, 401);
  assert.equal((await anyone("POST", "/auth/sign-in", { email: p.email.toUpperCase(), password: "correct horse battery" })).status, 200);
  await p.call("POST", "/auth/sign-out");
  assert.equal((await p.call("GET", "/me")).status, 401);
});

test("a change made with a cookie must come from NIVRA's own pages", async () => {
  const p = await person();
  assert.equal((await p.call("POST", "/projects", { name: "X" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await p.call("POST", "/projects", { name: "X" })).status, 201);
});

test("roles: a viewer looks, a developer makes, an admin configures", async () => {
  const owner = await person();
  const join = async (role: string) => {
    const email = `${role}${Date.now()}@example.com`;
    const { token } = (await owner.call("POST", "/invitations", { email, role })).body;
    const other = await anyone("POST", "/auth/sign-up", { email: `not-${email}`, name: "Other", password: "correct horse battery", invitation: token });
    assert.equal(other.status, 400, "an invitation is for one address");
    return person({ email, invitation: token });
  };
  const [viewer, developer, adminUser] = [await join("viewer"), await join("developer"), await join("admin")];
  const project = (await owner.call("POST", "/projects", { name: "P" })).body.id;
  assert.equal((await viewer.call("GET", `/projects/${project}`)).status, 200);
  for (const [m, p, b] of [["POST", "/projects", { name: "X" }], ["PUT", `/projects/${project}/secrets/A`, { value: "x" }], ["POST", "/environments", { project_id: project, name: "x", image: "busybox" }]] as const) assert.equal((await viewer.call(m, p, b)).status, 403, p);
  assert.equal((await developer.call("POST", "/projects", { name: "X" })).status, 201);
  assert.equal((await developer.call("PUT", "/quotas", { max_machines: 1, max_cpus: 1, max_memory_mb: 512, max_timeout_s: 60 })).status, 403);
  assert.equal((await developer.call("GET", "/audit-events")).status, 403);
  assert.equal((await developer.call("POST", "/api-keys", { name: "up", role: "admin" })).status, 403, "a key can't outrank its maker");
  const limits = { max_machines: 5, max_cpus: 8, max_memory_mb: 4096, max_timeout_s: 600 };
  assert.equal((await adminUser.call("PUT", "/quotas", limits)).status, 403);
  assert.equal((await owner.call("PUT", "/quotas", limits)).status, 403, "on a shared cluster the operator sets the limits");
  await connect(owner.call);
  await new Promise((r) => setTimeout(r, 5100)); // The connection is looked up at most every five seconds.
  assert.equal((await owner.call("PUT", "/quotas", limits)).status, 200);
  const me = (await owner.call("GET", "/me")).body.user.id;
  assert.ok((await adminUser.call("PATCH", `/members/${me}`, { role: "viewer" })).status >= 400, "an admin can't lower an owner");
  assert.ok((await owner.call("DELETE", `/members/${me}`)).status >= 400, "the last owner stays");
});

test("API keys: shown once, limited to a project, and gone when revoked", async () => {
  const p = await person();
  const [a, b] = [(await p.call("POST", "/projects", { name: "A" })).body.id, (await p.call("POST", "/projects", { name: "B" })).body.id];
  const made = (await p.call("POST", "/api-keys", { name: "k", project_id: a })).body;
  const key = withKey(made.key);
  assert.equal((await key("GET", `/projects/${a}`)).status, 200);
  assert.equal((await key("GET", `/projects/${b}`)).status, 404);
  assert.ok((await key("POST", "/projects", { name: "C" })).status >= 400);
  assert.equal((await key("GET", "/virtax")).status, 403);
  assert.ok(!JSON.stringify((await p.call("GET", "/api-keys")).body).includes(made.key));
  assert.equal((await db()`select 1 from api_keys where key_hash = ${made.key}`).length, 0, "only a hash is stored");
  await p.call("DELETE", `/api-keys/${made.id}`);
  assert.equal((await key("GET", `/projects/${a}`)).status, 401);
});

test("one organization can't see, use or remove what another has", async () => {
  worker();
  const [ada, eve] = [await person(), await person()];
  const { project, template } = await prepared(ada.call);
  const e = (await ada.call("POST", "/executions", { project_id: project, name: "Mine", source: { template_id: template }, branches: [{ name: "One", agent: command("echo private > $NIVRA_ARTIFACTS/x.txt") }] })).body;
  const done = await settled(ada.call, e.id);
  const branch = done.branches[0].id;
  const art = (await ada.call("GET", `/artifacts?execution_id=${e.id}`)).body.data[0].id;
  const cpt = (await ada.call("GET", "/checkpoints")).body.data[0].id;
  assert.equal((await ada.call("GET", `/artifacts/${art}/content`)).status, 200);
  for (const path of [`/projects/${project}`, `/templates/${template}`, `/executions/${e.id}`, `/branches/${branch}`, `/branches/${branch}/logs`, `/artifacts/${art}/content`, `/checkpoints/${cpt}`]) assert.equal((await eve.call("GET", path)).status, 404, path);
  for (const [m, path] of [["DELETE", `/templates/${template}`], ["DELETE", `/checkpoints/${cpt}`], ["POST", `/executions/${e.id}/cancel`], ["POST", `/executions/${e.id}/rerun`]] as const) assert.equal((await eve.call(m, path, m === "POST" ? {} : undefined)).status, 404, path);
  const own = (await eve.call("POST", "/projects", { name: "Eve" })).body.id;
  assert.equal((await eve.call("POST", "/environments", { project_id: own, name: "steal", checkpoint_id: cpt })).status, 404);
  assert.equal((await eve.call("POST", "/environments", { project_id: project, name: "steal", image: "busybox" })).status, 404);
  for (const path of ["/projects", "/templates", "/executions", "/checkpoints", "/artifacts", "/events"]) assert.ok(!JSON.stringify((await eve.call("GET", path)).body).includes(project), path);
  // Within one organization, a second project can't use the first one's checkpoint either.
  const second = (await ada.call("POST", "/projects", { name: "Second" })).body.id;
  assert.equal((await ada.call("POST", "/environments", { project_id: second, name: "x", checkpoint_id: cpt })).status, 404);
});

test("a repeated request with the same key happens once", async () => {
  const p = await person();
  const h = { "idempotency-key": "k1" };
  const [a, b] = [await p.call("POST", "/projects", { name: "Once" }, h), await p.call("POST", "/projects", { name: "Once" }, h)];
  assert.equal(a.body.id, b.body.id);
  assert.equal(b.headers.get("idempotent-replayed"), "true");
  assert.equal((await p.call("POST", "/projects", { name: "Other" }, h)).status, 422);
  assert.equal((await p.call("GET", "/projects")).body.data.length, 1);
});

test("a wrong request says what is wrong and where", async () => {
  const p = await person();
  const r = await p.call("POST", "/projects", { name: "" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body.error.details.issues, [{ path: "name", message: "Give it a name" }]);
  assert.ok(r.body.error.request_id);
});
