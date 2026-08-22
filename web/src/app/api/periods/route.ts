import { apiAccess } from "@/lib/access";
import { ensureCurrentPeriod, getOrCreatePeriod, listPeriods } from "@/lib/periods";

export async function GET() {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const periods = await listPeriods();
  if (!periods.length) {
    const current = await ensureCurrentPeriod();
    return Response.json({ periods: current ? [current] : [] });
  }
  return Response.json({ periods });
}

export async function POST(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const body = (await request.json()) as { year?: number; month?: number };
  const now = new Date();
  const year = body.year ?? now.getFullYear();
  const month = body.month ?? now.getMonth() + 1;
  const period = await getOrCreatePeriod(year, month);
  return Response.json({ period });
}
