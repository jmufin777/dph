import { requireWorkspaceId } from "./access";
import { query, queryOne } from "./db";
import { analyzeOcrText } from "./analyze";
import { getSettings } from "./settings";
import { recognizeImage } from "./ocr";
import { getOrCreatePeriod, getPeriod } from "./periods";
import {
  imageSize,
  rasterizePdf,
  saveUpload,
  thumbnail,
  toJpeg,
} from "./storage";
import { deleteDocumentWithFiles } from "./documents";
import { fileContentHash, findExistingFile, findExistingInvoice } from "./file-identity";
import { isoDate } from "./format";
import type { DocumentKind, DocumentPage, DocumentRecord, DocumentSource } from "./types";

export type IngestInput = {
  buffer: Buffer;
  mime: string;
  fileName: string;
  periodId: string;
  source: DocumentSource;
  kind?: DocumentKind;
  skipOcr?: boolean;
  fileMtime?: Date | null;
};

export async function ingestFile(input: IngestInput) {
  const period = await getPeriod(input.periodId);
  const workspaceId = period?.workspace_id ?? (await requireWorkspaceId());
  const isPdf = input.mime === "application/pdf" || input.fileName.toLowerCase().endsWith(".pdf");
  const storedMime = isPdf ? "application/pdf" : "image/jpeg";
  const hash = fileContentHash(input.buffer);
  const existing = await findExistingFile({
    hash,
    size: input.buffer.length,
    mime: storedMime,
    fileName: input.fileName,
    mtime: input.fileMtime,
  });
  if (existing) {
    if (input.kind && input.kind !== existing.kind && input.kind === "issued") {
      const moved = await queryOne<DocumentRecord>(
        "update dph.documents set kind = $2, updated_at = now() where id = $1 returning *",
        [existing.id, input.kind],
      );
      return { document: moved ?? existing, pages: [], duplicate: true as const };
    }
    return { document: existing, pages: [], duplicate: true as const };
  }

  const original = await saveUpload(input.buffer, isPdf ? "pdf" : "bin", "originals", workspaceId);

  let pageBuffers: Buffer[];
  if (isPdf) {
    pageBuffers = await rasterizePdf(input.buffer);
  } else {
    pageBuffers = [await toJpeg(input.buffer, 2200, input.fileName, input.mime)];
  }
  if (!pageBuffers.length) {
    throw new Error("Soubor neobsahuje žádnou stránku.");
  }

  const first = pageBuffers[0];
  const size = await imageSize(first);
  const thumb = await thumbnail(first);
  const thumbPath = await saveUpload(thumb, "jpg", "thumbs", workspaceId);

  const doc = await queryOne<DocumentRecord>(
    `insert into dph.documents
      (period_id, workspace_id, source, kind, file_name, mime_type, content_hash, file_size, file_mtime,
       storage_path, thumbnail_path, page_count, width_px, height_px)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     returning *`,
    [
      input.periodId,
      workspaceId,
      input.source,
      input.kind ?? "received",
      input.fileName,
      isPdf ? "application/pdf" : "image/jpeg",
      hash,
      input.buffer.length,
      input.fileMtime ?? null,
      original,
      thumbPath,
      pageBuffers.length,
      size.width,
      size.height,
    ],
  );
  if (!doc) throw new Error("Doklad se nepodařilo uložit.");

  const pages: DocumentPage[] = [];
  for (const [index, buf] of pageBuffers.entries()) {
    const pagePath = await saveUpload(buf, "jpg", "pages", workspaceId);
    const pageSize = await imageSize(buf);
    const page = await queryOne<DocumentPage>(
      `insert into dph.document_pages
        (document_id, page_index, storage_path, mime_type, width_px, height_px)
       values ($1,$2,$3,'image/jpeg',$4,$5)
       returning *`,
      [doc.id, index, pagePath, pageSize.width, pageSize.height],
    );
    if (page) pages.push(page);
  }

  if (!input.skipOcr) {
    try {
      const analyzed = await analyzeDocument(doc.id);
      if (analyzed.duplicate) return { document: analyzed.document, pages: [], duplicate: true };
    } catch (error) {
      await queryOne(
        `update dph.documents
         set analysis = jsonb_build_object('engine','pending','notes',$2),
             updated_at = now()
         where id = $1`,
        [doc.id, error instanceof Error ? error.message : "OCR se nepodařilo"],
      );
    }
  }

  const fresh = await queryOne<DocumentRecord>(
    "select * from dph.documents where id = $1",
    [doc.id],
  );
  return { document: fresh ?? doc, pages, duplicate: false as const };
}

function periodFromIsoDate(value: string | null) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

async function applyExtracted(id: string, ocrText: string) {
  const existing = await queryOne<DocumentRecord>("select * from dph.documents where id = $1", [id]);
  const settings = await getSettings();
  const extracted = await analyzeOcrText(ocrText, {
    hintKind: existing?.kind,
    issuerIco: settings.issuer_ico,
  });
  if (!extracted.doc_number) {
    const fromFile = existing?.file_name?.match(/(\d{6,12})/)?.[1];
    if (fromFile) extracted.doc_number = fromFile;
  }
  const slot = periodFromIsoDate(extracted.duzp ?? extracted.issue_date);
  const period = slot
    ? await getOrCreatePeriod(slot.year, slot.month, existing?.workspace_id)
    : null;
  return queryOne<DocumentRecord>(
    `update dph.documents set
       ocr_text = $2,
       duzp = $3,
       issue_date = $4,
       doc_number = $5,
       counterparty_name = $6,
       ico = $7,
       dic = $8,
       currency = $9,
       amount_net = $10,
       amount_vat = $11,
       amount_gross = $12,
       vat_rate = $13,
       kind = coalesce($14, kind),
       analysis = $15::jsonb,
       period_id = coalesce($16, period_id),
       updated_at = now()
     where id = $1
     returning *`,
    [
      id,
      ocrText,
      isoDate(extracted.duzp),
      isoDate(extracted.issue_date),
      extracted.doc_number,
      extracted.counterparty_name,
      extracted.ico,
      extracted.dic,
      extracted.currency,
      extracted.amount_net,
      extracted.amount_vat,
      extracted.amount_gross,
      extracted.vat_rate,
      extracted.kind,
      JSON.stringify(extracted.analysis),
      period?.id ?? null,
    ],
  );
}

export async function reparseStoredDocument(id: string) {
  const existing = await queryOne<DocumentRecord>("select * from dph.documents where id = $1", [id]);
  if (!existing?.ocr_text) throw new Error("Doklad nemá OCR text.");
  return applyExtracted(id, existing.ocr_text);
}

export async function reparseAllStored() {
  const workspaceId = await requireWorkspaceId();
  const docs = await query<DocumentRecord>(
    "select * from dph.documents where workspace_id = $1 and ocr_text is not null and ocr_text <> ''",
    [workspaceId],
  );
  const updated: DocumentRecord[] = [];
  for (const doc of docs) {
    const next = await applyExtracted(doc.id, doc.ocr_text ?? "");
    if (next) updated.push(next);
  }
  return updated;
}

async function keepOldestInvoice(current: DocumentRecord) {
  const twin = await findExistingInvoice(current);
  if (!twin) return { document: current, duplicate: false as const };
  const currentOlder = new Date(current.created_at) <= new Date(twin.created_at);
  const keep = currentOlder ? current : twin;
  const drop = currentOlder ? twin : current;
  if (drop.id !== keep.id) await deleteDocumentWithFiles(drop.id);
  return { document: keep, duplicate: true as const };
}

export async function analyzeDocument(id: string, reuseText = false) {
  let updated: DocumentRecord | null = null;
  if (reuseText) {
    const existing = await queryOne<DocumentRecord>("select * from dph.documents where id = $1", [id]);
    if (existing?.ocr_text) updated = await applyExtracted(id, existing.ocr_text);
  }
  if (!updated) {
    const pages = await query<DocumentPage>(
      "select * from dph.document_pages where document_id = $1 order by page_index",
      [id],
    );
    if (!pages.length) throw new Error("Doklad nemá stránky.");

    const texts: string[] = [];
    for (const page of pages) {
      const { readStored } = await import("./storage");
      const buf = await readStored(page.storage_path);
      const ocr = await recognizeImage(buf, page.mime_type ?? "image/jpeg");
      texts.push(ocr.text);
    }
    updated = await applyExtracted(id, texts.join("\n\n---\n\n"));
  }
  if (!updated) throw new Error("Analýza nic nevrátila.");
  return keepOldestInvoice(updated);
}
