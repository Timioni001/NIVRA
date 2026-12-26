import { db } from "../db/index.ts";
import { checkPassword, hashPassword, newToken, sha256 } from "../core/crypto.ts";
import { AppError, conflict, invalid, notFound } from "../core/errors.ts";
import { newId } from "../core/ids.ts";
import { audit, outranks, requireOrgWide, require_, type Actor, type Role } from "./access.ts";

const SESSION_DAYS = 14;

export interface SessionInfo { token: string; expires: Date; user: { id: string; email: string; name: string }; org_id: string }

async function openSession(userId: string, orgId: string): Promise<{ token: string; expires: Date }> {
  const { token, hash } = newToken("nvs");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db()`insert into sessions (token_hash, user_id, org_id, expires_at) values (${hash}, ${userId}, ${orgId}, ${expires})`;
  return { token, expires };
}

export async function signUp(input: { email: string; name: string; password: string; organization?: string; invitation?: string }): Promise<SessionInfo> {
  const sql = db();
  const password = await hashPassword(input.password);
  const made = await sql.begin(async (tx) => {
    let invited: { id: string; org_id: string; role: Role } | undefined;
    if (input.invitation) {
      [invited] = await tx<{ id: string; org_id: string; role: Role }[]>`select id, org_id, role from invitations where token_hash = ${sha256(input.invitation)} and email = ${input.email} and accepted_at is null and expires_at > now() for update`;
      if (!invited) throw invalid("This invitation has expired or is for another email address. Ask for a new one.");
    } else if (process.env.NIVRA_SIGNUPS === "closed") {
      throw new AppError("forbidden", "Sign-ups are closed on this server. Ask an admin for an invitation.");
    }
    const user = { id: newId("usr"), email: input.email, name: input.name };
    const added = await tx`insert into users (id, email, name, password_hash) values (${user.id}, ${user.email}, ${user.name}, ${password}) on conflict (email) do nothing returning id`;
    if (!added.length) throw conflict("An account with this email already exists. Sign in instead.");
    const orgId = invited?.org_id ?? newId("org");
    if (invited) await tx`update invitations set accepted_at = now() where id = ${invited.id}`;
    else await tx`insert into organizations (id, name) values (${orgId}, ${input.organization ?? `${input.name}'s organization`})`;
    await tx`insert into memberships (org_id, user_id, role) values (${orgId}, ${user.id}, ${invited?.role ?? "owner"})`;
    await audit({ type: "user", id: user.id, userId: user.id, orgId, role: invited?.role ?? "owner", name: user.name }, "user.sign_up", { type: "user", id: user.id }, {}, tx);
    return { user, orgId };
  });
  return { ...(await openSession(made.user.id, made.orgId)), user: made.user, org_id: made.orgId };
}

export async function signIn(input: { email: string; password: string }): Promise<SessionInfo> {
  const [user] = await db()<{ id: string; email: string; name: string; password_hash: string }[]>`select * from users where email = ${input.email}`;
  if (!(await checkPassword(input.password, user?.password_hash)) || !user) throw new AppError("unauthenticated", "The email or password is wrong. Check both and try again.");
  const [m] = await db()<{ org_id: string }[]>`select org_id from memberships where user_id = ${user.id} order by created_at limit 1`;
  if (!m) throw new AppError("forbidden", "Your account isn't in any organization. Ask an admin to invite you.");
  return { ...(await openSession(user.id, m.org_id)), user: { id: user.id, email: user.email, name: user.name }, org_id: m.org_id };
}

export const signOut = async (token: string) => void (await db()`delete from sessions where token_hash = ${sha256(token)}`);

/**
 * Hackathon demo mode. NIVRA_DEMO_OPEN=1 removes the sign-in wall: every
 * unauthenticated request runs as the Demo Org's owner, so anyone who opens
 * the app can play around with the real product — create, fork, run, edit
 * and delete — with no account needed. A real session or API key still wins
 * over the demo identity when one is sent. Revert by unsetting NIVRA_DEMO_OPEN.
 */
export const demoOpen = () => process.env.NIVRA_DEMO_OPEN === "1" || process.env.NIVRA_DEMO_OPEN === "true";

const DEMO_EMAIL = "demo@nivra.video";

/** The demo identity: the Demo Org's owner, for anyone without a session. */
export async function demoActor(): Promise<Actor | undefined> {
  if (!demoOpen()) return undefined;
  const [r] = await db()<{ user_id: string; org_id: string; role: Role; name: string }[]>`
    select u.id as user_id, m.org_id, m.role, u.name from users u join memberships m on m.user_id = u.id where u.email = ${DEMO_EMAIL} order by m.created_at limit 1`;
  if (r) return { type: "user", id: r.user_id, userId: r.user_id, orgId: r.org_id, role: r.role, name: r.name };
  // Fresh database: provision the demo identity once. Its password is a
  // random value nobody knows, so nobody can sign in as Demo; the Demo
  // Org's owner membership is only ever used by the demo identity itself
  // and by a real API key made for it.
  const password = await hashPassword(newToken("nvs").token);
  const made = await db().begin(async (tx) => {
    const user = { id: newId("usr"), email: DEMO_EMAIL, name: "Demo User" };
    await tx`insert into users (id, email, name, password_hash) values (${user.id}, ${user.email}, ${user.name}, ${password})`;
    const orgId = newId("org");
    await tx`insert into organizations (id, name) values (${orgId}, ${"Demo Org"})`;
    await tx`insert into memberships (org_id, user_id, role) values (${orgId}, ${user.id}, ${"owner"})`;
    return { user, orgId };
  });
  return { type: "user", id: made.user.id, userId: made.user.id, orgId: made.orgId, role: "owner", name: "Demo User" };
}

export async function actorFromSession(token: string): Promise<Actor | undefined> {
  const [r] = await db()<{ user_id: string; org_id: string; role: Role; name: string }[]>`
    select s.user_id, s.org_id, m.role, u.name from sessions s join users u on u.id = s.user_id join memberships m on m.user_id = s.user_id and m.org_id = s.org_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()`;
  return r && { type: "user", id: r.user_id, userId: r.user_id, orgId: r.org_id, role: r.role, name: r.name };
}

/** A key never outranks the person who made it: when their role drops, so does the key's. */
export async function actorFromKey(token: string): Promise<Actor | undefined> {
  const [r] = await db()<{ id: string; user_id: string; org_id: string; role: Role; member: Role; name: string; project_id: string | null }[]>`
    update api_keys k set last_used_at = now() from memberships m
    where k.key_hash = ${sha256(token)} and k.revoked_at is null and (k.expires_at is null or k.expires_at > now()) and m.user_id = k.user_id and m.org_id = k.org_id
    returning k.id, k.user_id, k.org_id, k.role, m.role as member, k.name, k.project_id`;
  if (!r) return undefined;
  const base: Actor = { type: "api_key", id: r.id, userId: r.user_id, orgId: r.org_id, role: r.member, name: r.name, projectId: r.project_id ?? undefined };
  return outranks(base, r.role) ? { ...base, role: r.role } : base;
}

export async function switchOrg(actor: Actor, sessionToken: string, orgId: string): Promise<void> {
  const [m] = await db()`select 1 from memberships where user_id = ${actor.userId} and org_id = ${orgId}`;
  if (!m) throw notFound("organization");
  await db()`update sessions set org_id = ${orgId} where token_hash = ${sha256(sessionToken)}`;
}

export async function me(actor: Actor) {
  const sql = db();
  const [user] = await sql`select id, email, name from users where id = ${actor.userId}`;
  const orgs = await sql`select o.id, o.name, m.role from memberships m join organizations o on o.id = m.org_id where m.user_id = ${actor.userId} order by m.created_at`;
  const [org] = await sql`select id, name, max_machines, max_cpus, max_memory_mb, max_timeout_s from organizations where id = ${actor.orgId}`;
  return { user, organization: org, role: actor.role, organizations: actor.type === "user" ? orgs : orgs.filter((o) => o.id === actor.orgId), project_id: actor.projectId ?? null };
}

// ---- API keys

export async function listKeys(actor: Actor) {
  requireOrgWide(actor);
  const all = outranks(actor, "admin");
  return db()`select k.id, k.name, k.prefix, k.role, k.project_id, k.last_used_at, k.expires_at, k.created_at, u.name as created_by
    from api_keys k join users u on u.id = k.user_id where k.org_id = ${actor.orgId} and k.revoked_at is null ${all ? db()`` : db()`and k.user_id = ${actor.userId}`} order by k.created_at desc`;
}

export async function createKey(actor: Actor, input: { name: string; role: Role; project_id?: string | null; expires_in_days?: number | null }) {
  requireOrgWide(actor);
  if (!outranks(actor, input.role)) throw new AppError("forbidden", `You can't make a key with a higher role than your own (${actor.role}).`);
  if (input.project_id) {
    const [p] = await db()`select 1 from projects where id = ${input.project_id} and org_id = ${actor.orgId}`;
    if (!p) throw notFound("project");
  }
  const { token, hash } = newToken("nvk");
  const row = { id: newId("key"), prefix: token.slice(0, 10) };
  const expires = input.expires_in_days ? new Date(Date.now() + input.expires_in_days * 86_400_000) : null;
  await db()`insert into api_keys (id, org_id, user_id, name, prefix, key_hash, role, project_id, expires_at)
    values (${row.id}, ${actor.orgId}, ${actor.userId}, ${input.name}, ${row.prefix}, ${hash}, ${input.role}, ${input.project_id ?? null}, ${expires})`;
  await audit(actor, "api_key.create", { type: "api_key", id: row.id }, { name: input.name, role: input.role });
  return { ...row, name: input.name, role: input.role, project_id: input.project_id ?? null, expires_at: expires, key: token };
}

export async function revokeKey(actor: Actor, id: string): Promise<void> {
  requireOrgWide(actor);
  const done = await db()`update api_keys set revoked_at = now() where id = ${id} and org_id = ${actor.orgId} and revoked_at is null ${outranks(actor, "admin") ? db()`` : db()`and user_id = ${actor.userId}`} returning id`;
  if (!done.length) throw notFound("API key");
  await audit(actor, "api_key.revoke", { type: "api_key", id });
}

// ---- members

export async function listMembers(actor: Actor) {
  requireOrgWide(actor);
  const sql = db();
  const [members, invitations] = await Promise.all([
    sql`select u.id, u.name, u.email, m.role, m.created_at from memberships m join users u on u.id = m.user_id where m.org_id = ${actor.orgId} order by m.created_at`,
    sql`select id, email, role, expires_at from invitations where org_id = ${actor.orgId} and accepted_at is null and expires_at > now() order by created_at desc`,
  ]);
  return { members, invitations };
}

export async function invite(actor: Actor, input: { email: string; role: Role }) {
  require_(actor, "admin");
  requireOrgWide(actor);
  const [there] = await db()`select 1 from memberships m join users u on u.id = m.user_id where m.org_id = ${actor.orgId} and u.email = ${input.email}`;
  if (there) throw conflict("This person is already in your organization.");
  const { token, hash } = newToken("nvi");
  const id = newId("inv");
  await db()`insert into invitations (id, org_id, email, role, token_hash, expires_at, created_by) values (${id}, ${actor.orgId}, ${input.email}, ${input.role}, ${hash}, now() + interval '7 days', ${actor.userId})`;
  await audit(actor, "member.invite", { type: "invitation", id }, { email: input.email, role: input.role });
  return { id, email: input.email, role: input.role, token };
}

export async function acceptInvitation(actor: Actor, token: string): Promise<{ org_id: string }> {
  if (actor.type !== "user") throw new AppError("forbidden", "Accept invitations in the browser, signed in as yourself.");
  return db().begin(async (tx) => {
    const [i] = await tx<{ id: string; org_id: string; role: Role }[]>`select i.id, i.org_id, i.role from invitations i join users u on u.email = i.email
      where i.token_hash = ${sha256(token)} and u.id = ${actor.userId} and i.accepted_at is null and i.expires_at > now() for update of i`;
    if (!i) throw invalid("This invitation has expired or is for another email address. Ask for a new one.");
    await tx`insert into memberships (org_id, user_id, role) values (${i.org_id}, ${actor.userId}, ${i.role}) on conflict do nothing`;
    await tx`update invitations set accepted_at = now() where id = ${i.id}`;
    return { org_id: i.org_id };
  });
}

export async function revokeInvitation(actor: Actor, id: string): Promise<void> {
  require_(actor, "admin");
  requireOrgWide(actor);
  if (!(await db()`delete from invitations where id = ${id} and org_id = ${actor.orgId} and accepted_at is null returning id`).length) throw notFound("invitation");
}

async function keepAnOwner(tx: ReturnType<typeof db> | Parameters<Parameters<ReturnType<typeof db>["begin"]>[1]>[0], orgId: string, except: string): Promise<void> {
  const owners = await tx<{ user_id: string }[]>`select user_id from memberships where org_id = ${orgId} and role = 'owner' for update`;
  if (!owners.some((o) => o.user_id !== except)) throw conflict("An organization needs at least one owner. Make someone else an owner first.");
}

export async function setRole(actor: Actor, userId: string, role: Role): Promise<void> {
  require_(actor, "admin");
  requireOrgWide(actor);
  await db().begin(async (tx) => {
    const [m] = await tx<{ role: Role }[]>`select role from memberships where org_id = ${actor.orgId} and user_id = ${userId}`;
    if (!m) throw notFound("member");
    if (m.role === "owner" || role === "owner") require_(actor, "owner");
    if (m.role === "owner" && role !== "owner") await keepAnOwner(tx, actor.orgId, userId);
    await tx`update memberships set role = ${role} where org_id = ${actor.orgId} and user_id = ${userId}`;
    await audit(actor, "member.set_role", { type: "user", id: userId }, { role }, tx);
  });
}

export async function removeMember(actor: Actor, userId: string): Promise<void> {
  if (userId !== actor.userId) require_(actor, "admin");
  requireOrgWide(actor);
  await db().begin(async (tx) => {
    const [m] = await tx<{ role: Role }[]>`select role from memberships where org_id = ${actor.orgId} and user_id = ${userId}`;
    if (!m) throw notFound("member");
    if (m.role === "owner") {
      require_(actor, "owner");
      await keepAnOwner(tx, actor.orgId, userId);
    }
    await tx`delete from memberships where org_id = ${actor.orgId} and user_id = ${userId}`;
    await tx`delete from sessions where org_id = ${actor.orgId} and user_id = ${userId}`;
    await tx`update api_keys set revoked_at = now() where org_id = ${actor.orgId} and user_id = ${userId} and revoked_at is null`;
    await audit(actor, "member.remove", { type: "user", id: userId }, {}, tx);
  });
}
