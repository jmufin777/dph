import { cookies } from "next/headers";
import { pickWorkspace, WORKSPACE_COOKIE } from "@/lib/access";
import { hostRequiresAuth } from "@/lib/host";
import { headers } from "next/headers";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { workspaceId?: string };
  const workspace = body.workspaceId ? await pickWorkspace(body.workspaceId) : null;
  if (!workspace) return Response.json({ error: "Prostor není dostupný." }, { status: 403 });
  const jar = await cookies();
  const host = (await headers()).get("x-forwarded-host") || (await headers()).get("host");
  jar.set(WORKSPACE_COOKIE, workspace.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    secure: hostRequiresAuth(host),
  });
  return Response.json({ ok: true, workspace: { id: workspace.id, name: workspace.name } });
}
