import { requireWorkspaceId } from "./access";
import { query, queryOne } from "./db";
import { classifyDocumentKind, looksLikeIco } from "./issuer";
import type { DocumentKind, DocumentPage, DocumentRecord, PeriodLayout } from "./types";

export async function listDocuments(periodId?: string | null) {
  const workspaceId = await requireWorkspaceId();
  if (periodId) {
    return query<DocumentRecord>(
      `select * from dph.documents
        where workspace_id = $1 and period_id = $2
        order by coalesce(duzp, created_at::date) desc, created_at desc`,
      [workspaceId, periodId],
    );
  }
  return query<DocumentRecord>(
    "select * from dph.documents where workspace_id = $1 order by created_at desc limit 200",
    [workspaceId],
  );
}

export async function getDocument(id: string) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<DocumentRecord>(
    "select * from dph.documents where id = $1 and workspace_id = $2",
    [id, workspaceId],
  );
}

export async function listPages(documentId: string) {
  const document = await getDocument(documentId);
  if (!document) return [];
  return query<DocumentPage>(
    "select * from dph.document_pages where document_id = $1 order by page_index",
    [documentId],
  );
}

export async function getPage(id: string) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<DocumentPage>(
    `select p.* from dph.document_pages p
       join dph.documents d on d.id = p.document_id
      where p.id = $1 and d.workspace_id = $2`,
    [id, workspaceId],
  );
}

export async function deleteDocument(id: string) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<DocumentRecord>(
    "delete from dph.documents where id = $1 and workspace_id = $2 returning *",
    [id, workspaceId],
  );
}

export async function deleteDocumentWithFiles(id: string) {
  const { removeStored } = await import("./storage");
  const pages = await listPages(id);
  const document = await deleteDocument(id);
  if (document) {
    await removeStored(document.storage_path);
    await removeStored(document.thumbnail_path);
    for (const page of pages) await removeStored(page.storage_path);
  }
  return document;
}

export async function purgeAllDocuments() {
  const workspaceId = await requireWorkspaceId();
  const { removeStored, emptyFolder } = await import("./storage");
  const docs = await query<DocumentRecord>(
    "select * from dph.documents where workspace_id = $1",
    [workspaceId],
  );
  const pages = await query<DocumentPage>(
    `select p.* from dph.document_pages p
       join dph.documents d on d.id = p.document_id
      where d.workspace_id = $1`,
    [workspaceId],
  );
  await query(
    `delete from dph.document_pages p using dph.documents d
      where p.document_id = d.id and d.workspace_id = $1`,
    [workspaceId],
  );
  await query("delete from dph.documents where workspace_id = $1", [workspaceId]);
  await query("update dph.layouts set pages = '[]'::jsonb, updated_at = now() where workspace_id = $1", [
    workspaceId,
  ]);
  for (const doc of docs) {
    await removeStored(doc.storage_path);
    await removeStored(doc.thumbnail_path);
  }
  for (const page of pages) await removeStored(page.storage_path);
  await emptyFolder(`workspaces/${workspaceId}/originals`);
  await emptyFolder(`workspaces/${workspaceId}/pages`);
  await emptyFolder(`workspaces/${workspaceId}/thumbs`);
  await emptyFolder(`workspaces/${workspaceId}/uploads`);
  return { documents: docs.length, pages: pages.length };
}

export async function getLayout(periodId: string) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<PeriodLayout>(
    "select * from dph.layouts where period_id = $1 and workspace_id = $2",
    [periodId, workspaceId],
  );
}

export async function upsertLayout(
  periodId: string,
  pages: PeriodLayout["pages"],
  pageWidth: number,
  pageHeight: number,
) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<PeriodLayout>(
    `insert into dph.layouts (period_id, workspace_id, pages, page_width, page_height, updated_at)
     values ($1, $2, $3::jsonb, $4, $5, now())
     on conflict (period_id) do update
       set pages = excluded.pages,
           workspace_id = excluded.workspace_id,
           page_width = excluded.page_width,
           page_height = excluded.page_height,
           updated_at = now()
     returning *`,
    [periodId, workspaceId, JSON.stringify(pages), Math.round(pageWidth), Math.round(pageHeight)],
  );
}

export async function periodSummary(periodId: string) {
  const workspaceId = await requireWorkspaceId();
  const row = await queryOne<{
    docs: string;
    issued_vat: string;
    received_vat: string;
    issued_gross: string;
    received_gross: string;
    issued_docs: string;
    received_docs: string;
  }>(
    `select
       count(*)::text as docs,
       coalesce(sum(amount_vat) filter (where kind = 'issued'), 0)::text as issued_vat,
       coalesce(sum(amount_vat) filter (where kind in ('received','receipt')), 0)::text as received_vat,
       coalesce(sum(amount_gross) filter (where kind = 'issued'), 0)::text as issued_gross,
       coalesce(sum(amount_gross) filter (where kind in ('received','receipt')), 0)::text as received_gross,
       coalesce(count(*) filter (where kind = 'issued'), 0)::text as issued_docs,
       coalesce(count(*) filter (where kind in ('received','receipt','credit','other')), 0)::text as received_docs
     from dph.documents
     where workspace_id = $1 and period_id = $2`,
    [workspaceId, periodId],
  );
  return {
    docs: Number(row?.docs ?? 0),
    issuedVat: Number(row?.issued_vat ?? 0),
    receivedVat: Number(row?.received_vat ?? 0),
    issuedGross: Number(row?.issued_gross ?? 0),
    receivedGross: Number(row?.received_gross ?? 0),
    issuedDocs: Number(row?.issued_docs ?? 0),
    receivedDocs: Number(row?.received_docs ?? 0),
    liability: Number(row?.issued_vat ?? 0) - Number(row?.received_vat ?? 0),
  };
}

export async function reclassifyByIssuer(issuerIco: string) {
  if (!looksLikeIco(issuerIco)) return 0;
  const workspaceId = await requireWorkspaceId();
  const docs = await query<{ id: string; ocr_text: string; kind: DocumentKind }>(
    "select id, ocr_text, kind from dph.documents where workspace_id = $1 and ocr_text is not null",
    [workspaceId],
  );
  let changed = 0;
  for (const doc of docs) {
    const kind = classifyDocumentKind(doc.ocr_text, doc.kind, issuerIco);
    if (kind === doc.kind) continue;
    await queryOne(
      "update dph.documents set kind = $2, updated_at = now() where id = $1 and workspace_id = $3",
      [doc.id, kind, workspaceId],
    );
    changed += 1;
  }
  return changed;
}

export async function fileBelongsToWorkspace(rel: string) {
  const workspaceId = await requireWorkspaceId();
  const row = await queryOne(
    `select 1
       from dph.documents
      where workspace_id = $1
        and (storage_path = $2 or thumbnail_path = $2)
      union
     select 1
       from dph.document_pages p
       join dph.documents d on d.id = p.document_id
      where d.workspace_id = $1 and p.storage_path = $2`,
    [workspaceId, rel],
  );
  return Boolean(row);
}
