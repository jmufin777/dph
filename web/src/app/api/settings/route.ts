import { apiAccess } from "@/lib/access";
import { reclassifyByIssuer } from "@/lib/documents";
import { getSettings, saveSettings } from "@/lib/settings";

export async function GET() {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const settings = await getSettings();
  return Response.json({
    settings: {
      ...settings,
      idoklad_client_secret: settings.idoklad_client_secret ? "••••••••" : "",
      openai_api_key: settings.openai_api_key ? "••••••••" : "",
    },
    hasSecret: Boolean(settings.idoklad_client_secret),
    hasAi: Boolean(settings.openai_api_key),
  });
}

export async function PUT(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const body = (await request.json()) as Record<string, string>;
  const patch: Record<string, string> = {};
  for (const key of [
    "issuer_ico",
    "idoklad_client_id",
    "idoklad_client_secret",
    "openai_api_key",
    "openai_base_url",
    "openai_model",
  ]) {
    if (key in body && body[key] && !body[key].includes("•")) {
      patch[key] = body[key];
    }
    if (key in body && body[key] === "") patch[key] = "";
  }
  const settings = await saveSettings(patch);
  const reclassified = settings.issuer_ico ? await reclassifyByIssuer(settings.issuer_ico) : 0;
  return Response.json({
    settings: {
      ...settings,
      idoklad_client_secret: settings.idoklad_client_secret ? "••••••••" : "",
      openai_api_key: settings.openai_api_key ? "••••••••" : "",
    },
    reclassified,
  });
}
