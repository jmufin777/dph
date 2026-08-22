import { apiAccess } from "@/lib/access";
import { queryOne } from "@/lib/db";
import { downloadPdf, fetchByDuzp } from "@/lib/idoklad";
import { ingestFile } from "@/lib/ingest";
import { renderIdokladCard } from "@/lib/invoice-card";
import { getPeriod, periodRange } from "@/lib/periods";
import type { DocumentRecord } from "@/lib/types";

export async function POST(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const body = (await request.json()) as { periodId?: string };
  if (!body.periodId) return Response.json({ error: "Chybí periodId" }, { status: 400 });
  const period = await getPeriod(body.periodId);
  if (!period) return Response.json({ error: "Období nenalezeno" }, { status: 404 });

  const { from, to } = periodRange(period.year, period.month);
  const { docs, errors } = await fetchByDuzp(from, to);

  const imported: DocumentRecord[] = [];
  const skipped: string[] = [];

  for (const doc of docs) {
    const existing = await queryOne<DocumentRecord>(
      "select * from dph.documents where workspace_id = $1 and idoklad_type = $2 and idoklad_id = $3",
      [gate.ctx.workspace.id, doc.type, doc.id],
    );
    if (existing) {
      skipped.push(doc.documentNumber);
      continue;
    }

    const pdf = await downloadPdf(doc.type, doc.id).catch(() => null);
    const buffer = pdf?.buffer ?? (await renderIdokladCard(doc));
    const mime = pdf?.mime ?? "image/jpeg";
    const fileName = pdf
      ? `${doc.documentNumber}.pdf`
      : `${doc.documentNumber}.jpg`;

    const result = await ingestFile({
      buffer,
      mime,
      fileName,
      periodId: period.id,
      source: "idoklad",
      kind: doc.kind,
      skipOcr: true,
    });

    const updated = await queryOne<DocumentRecord>(
      `update dph.documents set
         duzp = $2, issue_date = $3, doc_number = $4, counterparty_name = $5,
         ico = $6, dic = $7, currency = $8, amount_net = $9, amount_vat = $10,
         amount_gross = $11, vat_rate = $12, idoklad_id = $13, idoklad_type = $14,
         ocr_text = $15, updated_at = now()
       where id = $1 returning *`,
      [
        result.document.id,
        doc.dateOfTaxing,
        doc.dateOfIssue,
        doc.documentNumber,
        doc.partner,
        doc.ico,
        doc.dic,
        doc.currency,
        doc.totalWithoutVat,
        doc.vat,
        doc.totalWithVat,
        doc.vatRate,
        doc.id,
        doc.type,
        `iDoklad ${doc.type} #${doc.id}`,
      ],
    );
    if (updated) imported.push(updated);
  }

  return Response.json({
    from,
    to,
    found: docs.length,
    imported: imported.length,
    skipped: skipped.length,
    documents: imported,
    errors,
  });
}
