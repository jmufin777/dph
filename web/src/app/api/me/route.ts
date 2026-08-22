import { getAuthContext } from "@/lib/access";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return Response.json({ user: null }, { status: 401 });
  return Response.json({
    email: ctx.email,
    name: ctx.user.name,
    requireAuth: ctx.requireAuth,
    isAdmin: ctx.isAdmin,
    workspace: ctx.workspace
      ? { id: ctx.workspace.id, name: ctx.workspace.name, slug: ctx.workspace.slug, role: ctx.workspace.role }
      : null,
    workspaces: ctx.workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      role: w.role,
    })),
  });
}
