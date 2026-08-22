import { apiAccess } from "@/lib/access";
import { purgeAllDocuments } from "@/lib/documents";

export const runtime = "nodejs";

export async function POST() {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const result = await purgeAllDocuments();
  return Response.json({ ok: true, ...result });
}
