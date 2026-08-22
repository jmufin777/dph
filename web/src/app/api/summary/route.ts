import { apiAccess } from "@/lib/access";
import { periodSummary } from "@/lib/documents";
import { ensureCurrentPeriod, getPeriod } from "@/lib/periods";

export async function GET(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const url = new URL(request.url);
  const periodId = url.searchParams.get("periodId") ?? (await ensureCurrentPeriod())?.id;
  if (!periodId) return Response.json({ error: "Chybí období" }, { status: 400 });
  const period = await getPeriod(periodId);
  const summary = await periodSummary(periodId);
  return Response.json({ period, summary });
}
