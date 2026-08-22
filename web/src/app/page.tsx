"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePeriod } from "@/components/PeriodContext";
import { formatDate, kindLabel, money, periodLabel, sourceLabel } from "@/lib/format";
import type { DocumentRecord } from "@/lib/types";

type Summary = {
  docs: number;
  issuedVat: number;
  receivedVat: number;
  issuedGross: number;
  receivedGross: number;
  issuedDocs: number;
  receivedDocs: number;
  liability: number;
};

export default function HomePage() {
  const { period } = usePeriod();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [purging, setPurging] = useState(false);

  async function reload() {
    if (!period) return;
    const [sumRes, docRes] = await Promise.all([
      fetch(`/api/summary?periodId=${period.id}`),
      fetch(`/api/documents?periodId=${period.id}`),
    ]);
    const sumData = await sumRes.json();
    const docData = await docRes.json();
    setSummary(sumData.summary);
    setDocs(docData.documents ?? []);
  }

  useEffect(() => {
    void reload();
  }, [period]);

  async function purgeAll() {
    if (!confirm("Smazat všechny doklady, soubory a sestavy? Pak je nahrajete znovu. Období zůstanou.")) {
      return;
    }
    setPurging(true);
    await fetch("/api/documents/purge", { method: "POST" });
    setPurging(false);
    await reload();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-stamp">Evidence DPH</p>
          <h1 className="serif mt-1 text-4xl md:text-5xl">
            {period ? periodLabel(period.year, period.month) : "Období"}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/foto" className="rounded-full bg-ink px-4 py-2 text-sm text-paper">
            Fotit doklad
          </Link>
          <Link href="/nahrat" className="rounded-full border border-ink px-4 py-2 text-sm">
            Nahrát PDF
          </Link>
          <Link href="/sestava" className="rounded-full border border-ink/20 px-4 py-2 text-sm">
            Sestava
          </Link>
          <button
            type="button"
            onClick={() => void purgeAll()}
            disabled={purging}
            className="rounded-full border border-stamp px-4 py-2 text-sm text-stamp disabled:opacity-50"
          >
            {purging ? "Mažu…" : "Smazat vše"}
          </button>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Příjmy" value={money(summary?.issuedGross ?? 0)} />
        <Stat label="DPH k zaplacení" value={money(summary?.issuedVat ?? 0)} />
        <Stat label="DPH k odpočtu" value={money(summary?.receivedVat ?? 0)} />
        <Stat
          label={(summary?.liability ?? 0) >= 0 ? "DPH k úhradě" : "Nadměrný odpočet"}
          value={money(Math.abs(summary?.liability ?? 0))}
          accent
        />
      </section>

      <DocSection
        title="Příjmy — vydané faktury"
        empty="Zatím žádné vydané faktury. Nahrajte je do boxu Příjmy."
        docs={docs.filter((doc) => doc.kind === "issued")}
      />
      <DocSection
        title="Nákupy — DPH k odpočtu"
        empty="Zatím žádné přijaté doklady. Nahrajte účtenky a faktury do boxu Nákupy."
        docs={docs.filter((doc) => doc.kind !== "issued")}
      />
    </div>
  );
}

function DocSection({
  title,
  empty,
  docs,
}: {
  title: string;
  empty: string;
  docs: DocumentRecord[];
}) {
  return (
    <section className="rounded-2xl border border-line bg-card">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="serif text-2xl">{title}</h2>
        <span className="text-sm text-ink-soft">{docs.length}</span>
      </div>
      <ul className="divide-y divide-line/70">
        {docs.length === 0 && (
          <li className="px-4 py-10 text-center text-ink-soft">{empty}</li>
        )}
        {docs.map((doc) => (
          <li key={doc.id}>
            <Link
              href={`/doklady/${doc.id}`}
              className="flex items-center gap-4 px-4 py-3 hover:bg-paper"
            >
              <div className="h-14 w-10 overflow-hidden rounded border border-line bg-paper-deep">
                {doc.thumbnail_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/files/${doc.thumbnail_path}`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {doc.counterparty_name || doc.file_name || "Doklad"}
                </div>
                <div className="text-xs text-ink-soft">
                  {kindLabel(doc.kind)} · {sourceLabel(doc.source)} ·{" "}
                  {doc.doc_number || "bez čísla"} · DUZP {formatDate(doc.duzp)}
                </div>
              </div>
              <div className="text-right text-sm">{money(doc.amount_gross, doc.currency)}</div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className={`rounded-2xl border px-4 py-5 ${accent ? "border-stamp bg-card" : "border-line bg-card"}`}>
      <div className="text-xs uppercase tracking-wider text-muted">{label}</div>
      <div className="serif mt-2 text-2xl">{value}</div>
    </div>
  );
}
