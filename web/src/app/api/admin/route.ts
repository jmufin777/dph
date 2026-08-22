import { apiAdmin } from "@/lib/access";
import {
  addMember,
  createUser,
  createWorkspace,
  getUserByEmail,
  isBootstrapAdmin,
  listMembers,
  listUsers,
  listWorkspaces,
  removeMember,
  setUserAdmin,
} from "@/lib/users";

export async function GET() {
  const gate = await apiAdmin();
  if (!gate.ok) return gate.response;
  const [users, workspaces, members] = await Promise.all([
    listUsers(),
    listWorkspaces(),
    listMembers(),
  ]);
  return Response.json({
    users: users.map((u) => ({
      ...u,
      is_admin: Boolean(u.is_admin) || isBootstrapAdmin(u.email),
      locked: isBootstrapAdmin(u.email),
    })),
    workspaces,
    members,
  });
}

export async function POST(request: Request) {
  const gate = await apiAdmin();
  if (!gate.ok) return gate.response;
  const body = (await request.json()) as {
    action?: string;
    email?: string;
    name?: string;
    slug?: string;
    workspaceId?: string;
    userId?: string;
    role?: string;
    isAdmin?: boolean;
  };

  if (body.action === "createUser") {
    if (!body.email?.includes("@")) return Response.json({ error: "E-mail." }, { status: 400 });
    const user = await createUser(body.email, body.name);
    return Response.json({ user });
  }

  if (body.action === "createWorkspace") {
    if (!body.name?.trim()) return Response.json({ error: "Název prostoru." }, { status: 400 });
    const workspace = await createWorkspace(body.name, body.slug);
    return Response.json({ workspace });
  }

  if (body.action === "addMember") {
    const email = body.email?.trim();
    const workspaceId = body.workspaceId;
    if (!email || !workspaceId) return Response.json({ error: "E-mail a prostor." }, { status: 400 });
    const user = (await getUserByEmail(email)) ?? (await createUser(email, body.name));
    if (!user) return Response.json({ error: "Uživatele se nepodařilo založit." }, { status: 400 });
    await addMember(workspaceId, user.id, body.role || "member");
    return Response.json({ ok: true });
  }

  if (body.action === "setAdmin") {
    if (!body.userId) return Response.json({ error: "Chybí uživatel." }, { status: 400 });
    try {
      const user = await setUserAdmin(body.userId, Boolean(body.isAdmin));
      return Response.json({ user });
    } catch (error) {
      const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 400;
      return Response.json(
        { error: error instanceof Error ? error.message : "Nelze změnit správce." },
        { status },
      );
    }
  }

  if (body.action === "removeMember") {
    if (!body.workspaceId || !body.userId) {
      return Response.json({ error: "Chybí člen." }, { status: 400 });
    }
    await removeMember(body.workspaceId, body.userId);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Neznámá akce." }, { status: 400 });
}
