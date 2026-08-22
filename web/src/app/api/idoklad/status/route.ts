import { apiAccess } from "@/lib/access";
import { pingIdoklad } from "@/lib/idoklad";
import { getSettings } from "@/lib/settings";

export async function GET() {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const settings = await getSettings();
  const configured = Boolean(settings.idoklad_client_id && settings.idoklad_client_secret);
  if (!configured) return Response.json({ configured: false, ok: false });
  try {
    await pingIdoklad();
    return Response.json({ configured: true, ok: true });
  } catch (error) {
    return Response.json({
      configured: true,
      ok: false,
      error: error instanceof Error ? error.message : "chyba",
    });
  }
}
