import { createHash } from "crypto";
import { requireWorkspaceId } from "./access";
import { query, queryOne } from "./db";
import type { DocumentRecord } from "./types";

export function fileContentHash(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function findExistingFile(input: {
  hash: string;
  size: number;
  mime: string;
  fileName: string;
  mtime?: Date | null;
}) {
  const workspaceId = await requireWorkspaceId();
  const byHash = await queryOne<DocumentRecord>(
    "select * from dph.documents where workspace_id = $1 and content_hash = $2 limit 1",
    [workspaceId, input.hash],
  );
  if (byHash) return byHash;

  if (input.size > 0 && input.fileName) {
    const byMeta = await queryOne<DocumentRecord>(
      `select * from dph.documents
        where workspace_id = $1
          and file_size = $2
          and coalesce(mime_type,'') = $3
          and lower(coalesce(file_name,'')) = lower($4)
        order by created_at
        limit 1`,
      [workspaceId, input.size, input.mime, input.fileName],
    );
    if (byMeta) return byMeta;
  }

  if (input.mtime && input.size > 0) {
    const byDate = await queryOne<DocumentRecord>(
      `select * from dph.documents
        where workspace_id = $1
          and file_size = $2
          and coalesce(mime_type,'') = $3
          and file_mtime is not null
          and abs(extract(epoch from (file_mtime - $4::timestamptz))) < 2
        order by created_at
        limit 1`,
      [workspaceId, input.size, input.mime, input.mtime.toISOString()],
    );
    if (byDate) return byDate;
  }

  return null;
}

function normalizeDocNumber(value: string | null | undefined) {
  if (!value) return null;
  const n = value.toLowerCase().replace(/[\s./_-]+/g, "");
  return n.length >= 3 ? n : null;
}

function asGross(value: string | number | null | undefined) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function findExistingInvoice(fields: {
  id: string;
  doc_number?: string | null;
  duzp?: string | null;
  ico?: string | null;
  amount_gross?: string | number | null;
}) {
  const number = normalizeDocNumber(fields.doc_number);
  const gross = asGross(fields.amount_gross);
  const duzp = fields.duzp ? String(fields.duzp).slice(0, 10) : null;
  const ico = fields.ico?.replace(/\s/g, "") || null;
  if (!number || gross == null) return null;
  const workspaceId = await requireWorkspaceId();

  if (duzp) {
    const byNumberDate = await queryOne<DocumentRecord>(
      `select * from dph.documents
        where workspace_id = $1
          and id <> $2
          and doc_number is not null
          and lower(regexp_replace(doc_number, '[\\s./_-]+', '', 'g')) = $3
          and duzp = $4::date
          and amount_gross is not null
          and abs(amount_gross - $5) < 0.06
        order by created_at
        limit 1`,
      [workspaceId, fields.id, number, duzp, gross],
    );
    if (byNumberDate) return byNumberDate;
  }

  if (ico && ico.length >= 8) {
    return queryOne<DocumentRecord>(
      `select * from dph.documents
        where workspace_id = $1
          and id <> $2
          and doc_number is not null
          and lower(regexp_replace(doc_number, '[\\s./_-]+', '', 'g')) = $3
          and regexp_replace(coalesce(ico,''), '\\s', '', 'g') = $4
          and amount_gross is not null
          and abs(amount_gross - $5) < 0.06
        order by created_at
        limit 1`,
      [workspaceId, fields.id, number, ico, gross],
    );
  }

  return null;
}

export async function listHashDuplicates() {
  const workspaceId = await requireWorkspaceId();
  return query<{ content_hash: string; ids: string[] }>(
    `select content_hash, array_agg(id::text order by created_at) as ids
       from dph.documents
      where workspace_id = $1 and content_hash is not null
      group by content_hash
     having count(*) > 1`,
    [workspaceId],
  );
}