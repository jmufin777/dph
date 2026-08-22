"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isoDate, money } from "@/lib/format";
import type { DocumentPage, DocumentRecord } from "@/lib/types";

export default function DocumentPageView({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/documents/${id}`);
    const data = await res.json();
    setDoc(data.document);
    setPages(data.pages ?? []);
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function save(patch: Partial<DocumentRecord>) {
    setError(null);
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Uložení selhalo");
      return;
    }
    await load();
  }

  async function analyze() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/documents/${id}/analyze?reuse=1`, { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Analýza selhala");
      return;
    }
    setDoc(data.document);
  }

  async function remove() {
    if (!confirm("Smazat doklad?")) return;
    await fetch(`/api/documents/${id}`, { method: "DELETE" });
    router.push("/");
  }

  if (!doc) return <p>Načítám…</p>;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <h1 className="serif text-4xl">{doc.counterparty_name || doc.file_name || "Doklad"}</h1>
        <div className="space-y-3">
          {pages.map((page) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={page.id}
              src={`/api/files/${page.storage_path}`}
              alt={`Strana ${page.page_index + 1}`}
              className="w-full rounded-xl border border-line bg-card shadow"
            />
          ))}
        </div>
        {doc.ocr_text && (
          <details className="rounded-xl border border-line bg-card p-4 text-sm whitespace-pre-wrap text-ink-soft">
            <summary className="cursor-pointer text-ink">OCR text (Mac Vision)</summary>
            {doc.ocr_text}
          </details>
        )}
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-card p-4 space-y-3">
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-muted">Sekce</span>
            <select
              value={doc.kind}
              onChange={(e) => void save({ kind: e.target.value as DocumentRecord["kind"] })}
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-1.5"
            >
              <option value="issued">Příjem — vydaná faktura (DPH k zaplacení)</option>
              <option value="received">Nákup — přijatá faktura (DPH k odpočtu)</option>
              <option value="receipt">Paragon</option>
              <option value="credit">Dobropis</option>
              <option value="other">Ostatní</option>
            </select>
          </label>
          <Field label="Číslo" value={doc.doc_number ?? ""} onSave={(v) => save({ doc_number: v })} />
          <Field label="DUZP" value={isoDate(doc.duzp) ?? ""} type="date" onSave={(v) => save({ duzp: v })} />
          <Field
            label="Vystaveno"
            value={isoDate(doc.issue_date) ?? ""}
            type="date"
            onSave={(v) => save({ issue_date: v })}
          />
          <Field
            label="Protistrana"
            value={doc.counterparty_name ?? ""}
            onSave={(v) => save({ counterparty_name: v })}
          />
          <Field label="IČ" value={doc.ico ?? ""} onSave={(v) => save({ ico: v })} />
          <Field label="DIČ" value={doc.dic ?? ""} onSave={(v) => save({ dic: v })} />
          <Field
            label="Základ"
            value={doc.amount_net ?? ""}
            onSave={(v) => save({ amount_net: v })}
          />
          <Field label="DPH" value={doc.amount_vat ?? ""} onSave={(v) => save({ amount_vat: v })} />
          <Field
            label="Celkem"
            value={doc.amount_gross ?? ""}
            onSave={(v) => save({ amount_gross: v })}
          />
          <p className="text-sm text-ink-soft">Součet: {money(doc.amount_gross, doc.currency)}</p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void analyze()}
            disabled={busy}
            className="rounded-full bg-ink px-4 py-2 text-sm text-paper disabled:opacity-50"
          >
            {busy ? "Čtu Vision…" : "Znovu analyzovat"}
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            className="rounded-full border border-stamp px-4 py-2 text-sm text-stamp"
          >
            Smazat
          </button>
          {error && <p className="text-sm text-stamp">{error}</p>}
        </div>
      </aside>
    </div>
  );
}

function Field({
  label,
  value,
  type = "text",
  onSave,
}: {
  label: string;
  value: string;
  type?: string;
  onSave: (v: string) => void;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <label className="block text-sm">
      <span className="text-xs uppercase tracking-wider text-muted">{label}</span>
      <input
        type={type}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => local !== value && onSave(local)}
        className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-1.5"
      />
    </label>
  );
}
