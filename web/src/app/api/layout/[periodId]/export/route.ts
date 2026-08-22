import { apiAccess } from "@/lib/access";
import { getLayout, listDocuments, listPages, upsertLayout } from "@/lib/documents";
import { packPeriodLayout } from "@/lib/pack";
import { exportLayoutPdf } from "@/lib/pdf-export";
import { getPeriod } from "@/lib/periods";
import { A4_HEIGHT, A4_WIDTH } from "@/lib/types";

export async function GET(_request: Request, ctx: { params: Promise<{ periodId: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { periodId } = await ctx.params;
  const period = await getPeriod(periodId);
  if (!period) return new Response("Období nenalezeno", { status: 404 });

  let layout = await getLayout(periodId);
  if (!layout || !layout.pages?.length) {
    const documents = await listDocuments(periodId);
    const groups = await Promise.all(
      documents.map(async (document) => ({ document, pages: await listPages(document.id) })),
    );
    const pages = packPeriodLayout(groups);
    layout = await upsertLayout(periodId, pages, A4_WIDTH, A4_HEIGHT);
  }

  const pdf = await exportLayoutPdf({
    pages: layout?.pages ?? [],
    pageWidth: layout?.page_width,
    pageHeight: layout?.page_height,
    title: "Sestava dokladů",
    year: period.year,
    month: period.month,
    periodId,
  });

  const name = `dph-${period.year}-${String(period.month).padStart(2, "0")}.pdf`;
  return new Response(pdf, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${name}"`,
    },
  });
}
