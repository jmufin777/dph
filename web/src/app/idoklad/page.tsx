"use client";

import { useEffect, useState } from "react";
import { usePeriod } from "@/components/PeriodContext";
import { periodLabel } from "@/lib/format";

export default function IdokladPage() {
  const { period } = usePeriod();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        setClientId(d.settings?.idoklad_client_id ?? "");
        setClientSecret(d.settings?.idoklad_client_secret ?? "");
      });
    void fetch("/api/idoklad/status")
      .then((r) => r.json())
      .then((d) => setConnected(Boolean(d.ok)));
  }, []);

  async function saveKeys() {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        idoklad_client_id: clientId,
        idoklad_client_secret: clientSecret,
      }),
    });
    const res = await fetch("/api/idoklad/status");
    const data = await res.json();
    setConnected(Boolean(data.ok));
    setResult(data.ok ? "iDoklad je připojený." : data.error ?? "Údaje uložené, ale iDoklad neodpovídá.");
  }

  async function sync() {
    if (!period) return;
    setBusy(true);
    setResult(null);
    const res = await fetch("/api/idoklad/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ periodId: period.id }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setResult(data.error ?? "Synchronizace selhala.");
      return;
    }
    setResult(
      `DUZP ${data.from} – ${data.to}: nalezeno ${data.found}, přidáno ${data.imported}, přeskočeno ${data.skipped}.` +
        (data.errors?.length ? ` Upozornění: ${data.errors.join(" · ")}` : ""),
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-stamp">Napojení</p>
        <h1 className="serif text-4xl">iDoklad</h1>
        <p className="mt-2 text-ink-soft">
          Stáhne vydané a přijaté faktury, dobropisy a účtenky, jejichž DUZP spadá do{" "}
          <strong>{period ? periodLabel(period.year, period.month) : "období"}</strong>. Pokud iDoklad
          vrátí PDF, uloží se originál. Jinak se vygeneruje karta dokladu do sestavy.
        </p>
      </div>
      <div className="space-y-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Připojení API</h2>
        <p className="text-sm text-ink-soft">
          Dokumentace API klíče nevytváří. V iDokladu jděte v levém menu na{" "}
          <strong>Nastavení → Aplikace</strong> (ne Uživatelský účet), záložka{" "}
          <strong>API</strong>. Nahoře jsou <strong>Klíče pro použití v API</strong> —{" "}
          <strong>Vygenerovat</strong>. Tabulka „Přihlášené aplikace“ je jen seznam připojení.
          Potřebujete tarif Oblíbený nebo Prémiový.{" "}
          <a
            href="https://www.idoklad.cz/podpora/nastaveni-aplikace-idoklad"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Nápověda iDokladu
          </a>
        </p>
        <label className="block text-sm">
          <span className="text-xs uppercase tracking-wider text-muted">Client ID</span>
          <input
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            autoComplete="off"
            className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-xs uppercase tracking-wider text-muted">Client Secret</span>
          <input
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            autoComplete="off"
            className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void saveKeys()}
            className="rounded-full border border-ink px-4 py-2 text-sm"
          >
            Uložit a ověřit
          </button>
          {connected === true && <span className="text-sm text-ledger">Připojeno</span>}
          {connected === false && <span className="text-sm text-stamp">Nepřipojeno</span>}
        </div>
      </div>
      <button
        type="button"
        disabled={busy || !period}
        onClick={() => void sync()}
        className="rounded-full bg-ink px-5 py-2.5 text-paper disabled:opacity-50"
      >
        {busy ? "Stahuji z iDokladu…" : "Přidat doklady podle DUZP"}
      </button>
      {result && <p className="rounded-xl border border-line bg-card p-4 text-sm">{result}</p>}
    </div>
  );
}
