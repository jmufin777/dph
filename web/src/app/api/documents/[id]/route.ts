import { apiAccess } from "@/lib/access";
import { queryOne } from "@/lib/db";
import { deleteDocument, getDocument, listPages } from "@/lib/documents";
import { isoDate } from "@/lib/format";
import { removeStored } from "@/lib/storage";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { id } = await ctx.params;
  const document = await getDocument(id);
  if (!document) return Response.json({ error: "Nenalezeno" }, { status: 404 });
  const pages = await listPages(id);
  return Response.json({ document, pages });
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { id } = await ctx.params;
  const existing = await getDocument(id);
  if (!existing) return Response.json({ error: "Nenalezeno" }, { status: 404 });
  const body = (await request.json()) as Record<string, unknown>;
  const fields = [
    "duzp",
    "issue_date",
    "doc_number",
    "counterparty_name",
    "ico",
    "dic",
    "currency",
    "amount_net",
    "amount_vat",
    "amount_gross",
    "vat_rate",
    "kind",
    "period_id",
  ] as const;

  const sets: string[] = [];
  const values: unknown[] = [];
  for (const field of fields) {
    if (field in body) {
      let value = body[field] === "" ? null : body[field];
      if ((field === "duzp" || field === "issue_date") && value != null) {
        value = isoDate(value as string | Date);
      }
      values.push(value);
      sets.push(`${field} = $${values.length + 1}`);
    }
  }
  if (!sets.length) return Response.json({ error: "Nic k uložení" }, { status: 400 });
  values.unshift(id);
  values.push(existing.workspace_id);
  try {
    const document = await queryOne(
      `update dph.documents set ${sets.join(", ")}, updated_at = now() where id = $1 and workspace_id = $${values.length} returning *`,
      values,
    );
    return Response.json({ document });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Uložení selhalo" },
      { status: 400 },
    );
  }
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { id } = await ctx.params;
  const { listPages } = await import("@/lib/documents");
  const pages = await listPages(id);
  const document = await deleteDocument(id);
  if (document) {
    await removeStored(document.storage_path);
    await removeStored(document.thumbnail_path);
    for (const page of pages) await removeStored(page.storage_path);
  }
  return Response.json({ ok: true });
}
