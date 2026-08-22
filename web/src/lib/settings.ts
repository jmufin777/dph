import { getWorkspaceOrThrow } from "./access";
import { queryOne } from "./db";
import { normalizeIco } from "./issuer";
import type { AppSettings } from "./types";

const DEFAULTS: AppSettings = {
  issuer_ico: "",
  idoklad_client_id: "",
  idoklad_client_secret: "",
  openai_api_key: "",
  openai_base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
  openai_model: "gemini-3.5-flash-lite",
};

export async function getSettings(): Promise<AppSettings> {
  const workspace = await getWorkspaceOrThrow();
  const stored = (workspace.settings ?? {}) as Partial<AppSettings>;
  return {
    ...DEFAULTS,
    ...stored,
    issuer_ico: normalizeIco(stored.issuer_ico || process.env.ISSUER_ICO || ""),
    idoklad_client_id:
      stored.idoklad_client_id || process.env.IDOKLAD_CLIENT_ID || "",
    idoklad_client_secret:
      stored.idoklad_client_secret || process.env.IDOKLAD_CLIENT_SECRET || "",
    openai_api_key:
      stored.openai_api_key || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || "",
    openai_base_url:
      stored.openai_base_url || process.env.OPENAI_BASE_URL || DEFAULTS.openai_base_url,
    openai_model: stored.openai_model || process.env.OPENAI_MODEL || DEFAULTS.openai_model,
  };
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const workspace = await getWorkspaceOrThrow();
  const current = await getSettings();
  const next = {
    ...current,
    ...patch,
    issuer_ico: normalizeIco(patch.issuer_ico ?? current.issuer_ico),
  };
  await queryOne(
    "update dph.workspaces set settings = $2::jsonb where id = $1 returning id",
    [workspace.id, JSON.stringify(next)],
  );
  return next;
}
