import { apiAccess } from "@/lib/access";
import { getDocument } from "@/lib/documents";
import { analyzeDocument } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { id } = await ctx.params;
  if (!(await getDocument(id))) return Response.json({ error: "Nenalezeno" }, { status: 404 });
  const reuse = new URL(request.url).searchParams.get("reuse") === "1";
  try {
    const result = await analyzeDocument(id, reuse);
    return Response.json({ document: result.document, duplicate: result.duplicate });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Analýza selhala" },
      { status: 500 },
    );
  }
}
