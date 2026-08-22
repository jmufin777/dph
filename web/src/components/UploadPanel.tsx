"use client";

import { useState } from "react";
import Link from "next/link";
import { usePeriod } from "./PeriodContext";
import { formatDate, kindLabel, money } from "@/lib/format";
import { collectFromDrop, collectFromList, formatBytes, prepareForUpload } from "@/lib/prepare-upload";
import type { DocumentKind, DocumentRecord } from "@/lib/types";

export function UploadPanel({
  source = "upload",
  kind,
}: {
  source?: "upload" | "camera";
  kind: DocumentKind;
}) {
  const { period, followPeriodId } = usePeriod();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [previews, setPreviews] = useState<DocumentRecord[]>([]);

  async function sendPicked(raw: File[]) {
    const batch = collectFromList(raw);
    await sendBatch(batch.accepted, batch.skipped);
  }

  async function sendBatch(
    accepted: { file: File; path: string }[],
    skipped: { path: string; reason: string }[] = [],
  ) {
    if (!period) return;
    if (!accepted.length) {
      setErrors(skipped.map((s) => `${s.path}: ${s.reason}`));
      setMessage("Ve složce nejsou žádné PDF ani fotky.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setErrors([]);

    const created: string[] = [];
    let duplicateCount = 0;
    let newCount = 0;
    const landed = new Map<string, number>();
    const nextErrors = skipped.map((s) => `${s.path}: přeskočeno (${s.reason})`);

    for (const [index, item] of accepted.entries()) {
      const rawFile = item.file;
      setMessage(`Ukládám ${index + 1} / ${accepted.length}: ${item.path}`);
      try {
        const file = await prepareForUpload(rawFile);
        const form = new FormData();
        form.set("periodId", period.id);
        form.set("source", source);
        form.set("kind", kind);
        form.set("skipOcr", "1");
        form.append("files", file);
        const res = await fetch("/api/documents", { method: "POST", body: form });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          documents?: DocumentRecord[];
          duplicates?: DocumentRecord[];
          errors?: string[];
        };
        nextErrors.push(...(data.errors ?? []));
        duplicateCount += data.duplicates?.length ?? 0;
        for (const doc of data.duplicates ?? []) {
          setPreviews((prev) => (prev.some((item) => item.id === doc.id) ? prev : [...prev, doc]));
        }
        for (const doc of data.documents ?? []) {
          created.push(doc.id);
          setPreviews((prev) => [doc, ...prev.filter((item) => item.id !== doc.id)]);
        }
      } catch (error) {
        const text =
          error instanceof TypeError
            ? `${rawFile.name}: spojení se přerušilo (soubor je moc velký nebo server neodpověděl)`
            : `${rawFile.name}: ${error instanceof Error ? error.message : error}`;
        nextErrors.push(text);
      }
    }

    if (created.length) {
      setMessage(`Uloženo ${created.length} dokladů, čtu text (Vision)…`);
      for (const id of created) {
        const res = await fetch(`/api/documents/${id}/analyze`, { method: "POST" }).catch(() => null);
        const data = res
          ? ((await res.json().catch(() => ({}))) as { document?: DocumentRecord; duplicate?: boolean })
          : {};
        if (data.document?.period_id) {
          landed.set(data.document.period_id, (landed.get(data.document.period_id) ?? 0) + 1);
        }
        if (data.duplicate && data.document) {
          duplicateCount += 1;
          setPreviews((prev) => {
            const without = prev.filter((item) => item.id !== id);
            return without.some((item) => item.id === data.document!.id)
              ? without
              : [data.document!, ...without];
          });
        } else if (data.document) {
          newCount += 1;
          setPreviews((prev) => prev.map((item) => (item.id === id ? data.document! : item)));
        }
      }
    }

    const targetPeriod = [...landed.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (targetPeriod) await followPeriodId(targetPeriod);
    setErrors(nextErrors);
    setBusy(false);
    const parts = [];
    if (newCount) parts.push(`${newCount} nových`);
    if (duplicateCount) parts.push(`${duplicateCount} už v evidenci`);
    if (nextErrors.length) parts.push(`${nextErrors.length} se nezdařilo`);
    setMessage(parts.length ? `Hotovo: ${parts.join(", ")}.` : "Nic se neuložilo.");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label
          className="cursor-pointer rounded-2xl border border-dashed border-ink/40 bg-card px-4 py-3 text-sm"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void collectFromDrop(e.dataTransfer).then((batch) =>
              sendBatch(batch.accepted, batch.skipped),
            );
          }}
        >
          <span className="font-medium">Přetáhnout / vybrat soubory</span>
          <span className="ml-2 text-ink-soft">
            PDF, foto, HEIC · max {formatBytes(200 * 1024 * 1024)}
          </span>
          <input
            type="file"
            accept="image/*,application/pdf,.heic,.heif"
            multiple
            className="hidden"
            disabled={busy || !period}
            onChange={(e) => {
              void sendPicked([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <label className="inline-flex cursor-pointer rounded-full border border-ink/20 px-4 py-2 text-sm">
          Vybrat složku
          <input
            type="file"
            className="hidden"
            disabled={busy || !period}
            multiple
            {...{ webkitdirectory: "", directory: "" }}
            onChange={(e) => {
              void sendPicked([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {busy && <p className="text-sm text-ink-soft">{message ?? "Ukládám…"}</p>}
      {!busy && message && <p className="text-sm">{message}</p>}
      {errors.map((err) => (
        <p key={err} className="text-sm text-stamp">
          {err}
        </p>
      ))}
      {previews.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {previews.map((doc) => (
            <Link
              key={doc.id}
              href={`/doklady/${doc.id}`}
              className="overflow-hidden rounded-xl border border-line bg-card shadow-sm"
            >
              <div className="aspect-[3/4] bg-paper-deep">
                {doc.thumbnail_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/files/${doc.thumbnail_path}`}
                    alt=""
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-muted">
                    {doc.file_name}
                  </div>
                )}
              </div>
              <div className="space-y-0.5 p-2 text-xs">
                <div className="truncate font-medium">
                  {doc.counterparty_name || doc.file_name || "Doklad"}
                </div>
                <div className="text-ink-soft">
                  {kindLabel(doc.kind)} · DUZP {formatDate(doc.duzp)}
                </div>
                <div>{money(doc.amount_gross, doc.currency)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
