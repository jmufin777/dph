import { apiAccess } from "@/lib/access";
import { reparseAllStored } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST() {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const documents = await reparseAllStored();
  return Response.json({
    ok: true,
    count: documents.length,
    documents: documents.map((doc) => ({
      id: doc.id,
      file_name: doc.file_name,
      counterparty_name: doc.counterparty_name,
      amount_net: doc.amount_net,
      amount_vat: doc.amount_vat,
      amount_gross: doc.amount_gross,
      duzp: doc.duzp,
    })),
  });
}
