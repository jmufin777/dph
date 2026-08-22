import { createHash, randomInt, timingSafeEqual } from "crypto";
import { query, queryOne } from "./db";
import { isAdminEmail, magicSeconds } from "./host";
import { loginEmailContent, sendMail } from "./mail";

export type AppUser = {
  id: string;
  email: string;
  name: string | null;
  is_admin?: boolean;
  created_at: string;
};

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  settings: Record<string, unknown>;
  created_at: string;
  role?: string;
};

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function getUserByEmail(email: string) {
  return queryOne<AppUser>("select * from dph.users where email = $1", [normalizeEmail(email)]);
}

export async function listUsers() {
  return query<AppUser>("select * from dph.users order by created_at");
}

export async function createUser(email: string, name?: string | null) {
  return queryOne<AppUser>(
    `insert into dph.users (email, name, is_admin) values ($1, $2, false)
     on conflict (email) do update set name = coalesce(excluded.name, dph.users.name)
     returning *`,
    [normalizeEmail(email), name?.trim() || null],
  );
}

export function isBootstrapAdmin(email: string | null | undefined) {
  return isAdminEmail(email);
}

export function isAppAdmin(user: Pick<AppUser, "email" | "is_admin"> | null | undefined) {
  if (!user) return false;
  return Boolean(user.is_admin) || isBootstrapAdmin(user.email);
}

export async function setUserAdmin(userId: string, isAdmin: boolean) {
  const user = await queryOne<AppUser>("select * from dph.users where id = $1", [userId]);
  if (!user) return null;
  if (isBootstrapAdmin(user.email) && !isAdmin) {
    throw Object.assign(new Error("Tento účet je trvalý správce."), { status: 400 });
  }
  return queryOne<AppUser>(
    "update dph.users set is_admin = $2 where id = $1 returning *",
    [userId, isAdmin],
  );
}

export async function listWorkspaces() {
  return query<Workspace>("select * from dph.workspaces order by name");
}

export async function listWorkspacesForUser(userId: string) {
  return query<Workspace>(
    `select w.*, m.role
       from dph.workspaces w
       join dph.workspace_members m on m.workspace_id = w.id
      where m.user_id = $1
      order by w.name`,
    [userId],
  );
}

export async function getWorkspace(id: string) {
  return queryOne<Workspace>("select * from dph.workspaces where id = $1", [id]);
}

export async function getWorkspaceBySlug(slug: string) {
  return queryOne<Workspace>("select * from dph.workspaces where slug = $1", [slug]);
}

export async function createWorkspace(name: string, slug?: string) {
  const safe =
    (slug || name)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `ws-${Date.now()}`;
  return queryOne<Workspace>(
    `insert into dph.workspaces (name, slug) values ($1, $2) returning *`,
    [name.trim(), safe],
  );
}

export async function addMember(workspaceId: string, userId: string, role = "member") {
  const safeRole = role === "owner" ? "owner" : "member";
  return queryOne(
    `insert into dph.workspace_members (workspace_id, user_id, role)
     values ($1, $2, $3)
     on conflict (workspace_id, user_id) do update set role = excluded.role
     returning *`,
    [workspaceId, userId, safeRole],
  );
}

export async function removeMember(workspaceId: string, userId: string) {
  await query("delete from dph.workspace_members where workspace_id = $1 and user_id = $2", [
    workspaceId,
    userId,
  ]);
}

export async function listMembers(workspaceId?: string) {
  return query<{
    workspace_id: string;
    workspace_name: string;
    user_id: string;
    email: string;
    name: string | null;
    role: string;
  }>(
    `select m.workspace_id, w.name as workspace_name, u.id as user_id, u.email, u.name, m.role
       from dph.workspace_members m
       join dph.workspaces w on w.id = m.workspace_id
       join dph.users u on u.id = m.user_id
      where ($1::uuid is null or m.workspace_id = $1)
      order by w.name, u.email`,
    [workspaceId ?? null],
  );
}

export async function userIsMember(userId: string, workspaceId: string) {
  const row = await queryOne(
    "select 1 from dph.workspace_members where user_id = $1 and workspace_id = $2",
    [userId, workspaceId],
  );
  return Boolean(row);
}

function codeHash(email: string, code: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "dph-dev";
  return createHash("sha256").update(`${normalizeEmail(email)}:${code}:${secret}`).digest("hex");
}

function hashesEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function sendLoginCode(emailRaw: string) {
  const email = normalizeEmail(emailRaw);
  const user = await getUserByEmail(email);
  if (!user) return { sent: false as const };
  const workspaces = await listWorkspacesForUser(user.id);
  const code = String(randomInt(100000, 1000000));
  await query(
    "update dph.login_tokens set used_at = now() where email = $1 and used_at is null",
    [email],
  );
  const row = await queryOne<{ id: string }>(
    `insert into dph.login_tokens (email, code_hash, expires_at)
     values ($1, $2, now() + ($3::text || ' seconds')::interval)
     returning id`,
    [email, codeHash(email, code), String(magicSeconds())],
  );
  if (!row) throw new Error("Token se nepodařilo uložit.");
  const content = loginEmailContent({
    email,
    code,
    token: row.id,
    workspaces: workspaces.map((w) => w.name),
  });
  await sendMail({ to: email, ...content });
  return { sent: true as const, workspaces };
}

export async function consumeLogin(emailRaw: string, code?: string | null, token?: string | null) {
  const email = normalizeEmail(emailRaw);
  const user = await getUserByEmail(email);
  if (!user) return null;
  const rows = await query<{ id: string; code_hash: string }>(
    `select id, code_hash from dph.login_tokens
      where email = $1 and used_at is null and expires_at > now()
      order by created_at desc
      limit 8`,
    [email],
  );
  const match = token
    ? rows.find((row) => hashesEqual(row.id.replace(/-/g, ""), token.replace(/-/g, "")) || row.id === token)
    : code
      ? rows.find((row) => hashesEqual(row.code_hash, codeHash(email, code.trim())))
      : undefined;
  if (!match) return null;
  await query("update dph.login_tokens set used_at = now() where id = $1", [match.id]);
  return user;
}

export function userIsAdmin(email: string | null | undefined) {
  return isBootstrapAdmin(email);
}
