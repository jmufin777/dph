import { apiAccess } from "@/lib/access";
import { ingestFile } from "@/lib/ingest";
import { listDocuments } from "@/lib/documents";
import { ensureCurrentPeriod } from "@/lib/periods";
import type { DocumentKind, DocumentSource } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const url = new URL(request.url);
  const periodId = url.searchParams.get("periodId");
  const documents = await listDocuments(periodId);
  return Response.json({ documents });
}

export async function POST(request: Request) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Soubor se nepodařilo přijmout. Zkuste menší PDF nebo fotku." },
      { status: 413 },
    );
  }
  const files = form.getAll("files").filter((v): v is File => v instanceof File && v.size > 0);
  const periodId = String(form.get("periodId") ?? "");
  const source = (String(form.get("source") ?? "upload") || "upload") as DocumentSource;
  const kind = (form.get("kind") ? String(form.get("kind")) : undefined) as DocumentKind | undefined;
  const skipOcr = form.get("skipOcr") !== "0";

  const period = periodId || (await ensureCurrentPeriod())?.id;
  if (!period) return Response.json({ error: "Chybí období." }, { status: 400 });
  if (!files.length) return Response.json({ error: "Nic k nahrání." }, { status: 400 });

  const created = [];
  const duplicates = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await ingestFile({
        buffer,
        mime: file.type || "application/octet-stream",
        fileName: file.name || "doklad",
        periodId: period,
        source,
        kind,
        skipOcr,
        fileMtime: file.lastModified ? new Date(file.lastModified) : null,
      });
      if (result.duplicate) duplicates.push(result.document);
      else created.push(result.document);
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : error}`);
    }
  }

  return Response.json({ documents: created, duplicates, errors });
}
