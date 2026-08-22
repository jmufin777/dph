import { cookies, headers } from "next/headers";
import { devEmail, hostRequiresAuth } from "./host";
import { readSession, SESSION_COOKIE } from "./session";
import {
  getUserByEmail,
  getWorkspace,
  isAppAdmin,
  listWorkspacesForUser,
  type AppUser,
  type Workspace,
} from "./users";

export const WORKSPACE_COOKIE = "dph-workspace";

export type AuthContext = {
  email: string;
  user: AppUser;
  workspace: Workspace | null;
  workspaces: Workspace[];
  requireAuth: boolean;
  isAdmin: boolean;
};

export async function getAuthContext(): Promise<AuthContext | null> {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host");
  const requireAuth = hostRequiresAuth(host);
  let email: string | null = null;

  if (requireAuth) {
    const jar = await cookies();
    email = readSession(jar.get(SESSION_COOKIE)?.value)?.email ?? null;
    if (!email) return null;
  } else {
    email = devEmail();
  }

  const user = await getUserByEmail(email);
  if (!user) return requireAuth ? null : null;

  const workspaces = await listWorkspacesForUser(user.id);
  const jar = await cookies();
  const wanted = jar.get(WORKSPACE_COOKIE)?.value;
  const workspace =
    (wanted && workspaces.find((w) => w.id === wanted)) ||
    workspaces[0] ||
    (wanted ? await scopedWorkspace(wanted, user.id, workspaces) : null);

  return {
    email: user.email,
    user,
    workspace,
    workspaces,
    requireAuth,
    isAdmin: isAppAdmin(user),
  };
}

async function scopedWorkspace(id: string, userId: string, known: Workspace[]) {
  if (known.some((w) => w.id === id)) return known.find((w) => w.id === id) ?? null;
  void userId;
  return null;
}

export async function requireAccess() {
  const ctx = await getAuthContext();
  if (!ctx) {
    const error = Object.assign(new Error("Přihlaste se."), { status: 401 });
    throw error;
  }
  if (!ctx.workspace) {
    const error = Object.assign(new Error("Nemáte přiřazený prostor."), { status: 403 });
    throw error;
  }
  return ctx as AuthContext & { workspace: Workspace };
}

export async function requireWorkspaceId() {
  const ctx = await requireAccess();
  return ctx.workspace.id;
}

export async function requireAdmin() {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw Object.assign(new Error("Přihlaste se."), { status: 401 });
  }
  if (!ctx.isAdmin) {
    throw Object.assign(new Error("Jen správce."), { status: 403 });
  }
  return ctx;
}

export async function apiAccess() {
  try {
    return { ok: true as const, ctx: await requireAccess() };
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 401;
    const message = error instanceof Error ? error.message : "Přihlaste se.";
    return { ok: false as const, response: Response.json({ error: message }, { status }) };
  }
}

export async function apiAdmin() {
  try {
    return { ok: true as const, ctx: await requireAdmin() };
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 401;
    const message = error instanceof Error ? error.message : "Přihlaste se.";
    return { ok: false as const, response: Response.json({ error: message }, { status }) };
  }
}

export async function pickWorkspace(workspaceId: string) {
  const ctx = await getAuthContext();
  if (!ctx) return null;
  return ctx.workspaces.find((w) => w.id === workspaceId) ?? null;
}

export async function getWorkspaceOrThrow() {
  return (await requireAccess()).workspace;
}

export { getWorkspace };
