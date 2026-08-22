import { apiAccess } from "@/lib/access";
import { getLayout, listDocuments, listPages, upsertLayout } from "@/lib/documents";
import { getPeriod } from "@/lib/periods";
import { packPeriodLayout } from "@/lib/pack";
import { A4_HEIGHT, A4_WIDTH, type LayoutPage } from "@/lib/types";

export async function GET(_request: Request, ctx: { params: Promise<{ periodId: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { periodId } = await ctx.params;
  if (!(await getPeriod(periodId))) return Response.json({ error: "Období nenalezeno" }, { status: 404 });
  const layout = await getLayout(periodId);
  const documents = await listDocuments(periodId);
  const pagesByDoc = await Promise.all(
    documents.map(async (doc) => ({ doc, pages: await listPages(doc.id) })),
  );
  return Response.json({ layout, documents, pagesByDoc });
}

export async function PUT(request: Request, ctx: { params: Promise<{ periodId: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { periodId } = await ctx.params;
  if (!(await getPeriod(periodId))) return Response.json({ error: "Období nenalezeno" }, { status: 404 });
  const body = (await request.json()) as {
    pages: LayoutPage[];
    page_width?: number;
    page_height?: number;
  };
  const layout = await upsertLayout(
    periodId,
    body.pages ?? [],
    body.page_width ?? A4_WIDTH,
    body.page_height ?? A4_HEIGHT,
  );
  return Response.json({ layout });
}

export async function POST(request: Request, ctx: { params: Promise<{ periodId: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { periodId } = await ctx.params;
  if (!(await getPeriod(periodId))) return Response.json({ error: "Období nenalezeno" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { mode?: string };
  const documents = await listDocuments(periodId);
  const groups = await Promise.all(
    documents.map(async (document) => ({ document, pages: await listPages(document.id) })),
  );
  const pages = packPeriodLayout(groups);
  if (body.mode === "preview") return Response.json({ pages });
  const layout = await upsertLayout(periodId, pages, A4_WIDTH, A4_HEIGHT);
  return Response.json({ layout });
}
