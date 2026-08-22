"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UploadPanel } from "@/components/UploadPanel";

export default function UploadPage() {
  const [issuerIco, setIssuerIco] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setIssuerIco(d.settings?.issuer_ico ?? ""));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-stamp">Archiv</p>
        <h1 className="serif text-4xl">Nahrát doklady</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Vydané faktury jdou do příjmů — DPH z nich se platí. Ostatní doklady jsou nákupy a jejich
          DPH se odečte.
        </p>
        {issuerIco === "" && (
          <p className="mt-2 text-sm text-stamp">
            V{" "}
            <Link href="/nastaveni" className="underline">
              nastavení
            </Link>{" "}
            doplňte IČO, které vystavuje faktury. Pak se vydané a přijaté poznají i podle textu.
          </p>
        )}
        {issuerIco ? (
          <p className="mt-2 text-sm text-ink-soft">
            Vystavovatel IČO {issuerIco}. Doklad s tímto IČO u dodavatele spadne do příjmů.
          </p>
        ) : null}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-stamp/40 bg-card p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-stamp">Příjmy</p>
            <h2 className="serif text-2xl">Vydané faktury</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Faktury, které vystavujete. DPH z nich je k zaplacení.
            </p>
          </div>
          <UploadPanel kind="issued" />
        </section>
        <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Nákupy</p>
            <h2 className="serif text-2xl">Přijaté doklady</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Faktury, účtenky a paragony. DPH se odečte od DPH z příjmů.
            </p>
          </div>
          <UploadPanel kind="received" />
        </section>
      </div>
    </div>
  );
}
