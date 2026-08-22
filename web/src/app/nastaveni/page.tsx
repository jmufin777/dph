"use client";

import { useEffect, useState } from "react";
import { usePeriod } from "@/components/PeriodContext";

type Form = {
  issuer_ico: string;
  idoklad_client_id: string;
  idoklad_client_secret: string;
  openai_api_key: string;
  openai_base_url: string;
  openai_model: string;
  year: string;
  month: string;
};

export default function SettingsPage() {
  const { refresh } = usePeriod();
  const [form, setForm] = useState<Form>({
    issuer_ico: "",
    idoklad_client_id: "",
    idoklad_client_secret: "",
    openai_api_key: "",
    openai_base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
    openai_model: "gemini-3.5-flash-lite",
    year: String(new Date().getFullYear()),
    month: String(new Date().getMonth() + 1),
  });
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setForm((prev) => ({ ...prev, ...d.settings })));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await res.json()) as { reclassified?: number };
    setStatus(
      data.reclassified
        ? `Uloženo. ${data.reclassified} dokladů přesunuto podle IČO.`
        : "Uloženo.",
    );
  }

  async function addPeriod() {
    await fetch("/api/periods", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ year: Number(form.year), month: Number(form.month) }),
    });
    await refresh();
    setStatus("Období je připravené.");
  }

  async function purgeAll() {
    if (!confirm("Smazat všechny doklady, soubory a sestavy? Pak je nahrajete znovu.")) return;
    const res = await fetch("/api/documents/purge", { method: "POST" });
    const data = await res.json();
    setStatus(res.ok ? `Smazáno ${data.documents ?? 0} dokladů.` : "Smazání selhalo.");
  }

  async function ping() {
    const res = await fetch("/api/idoklad/status");
    const data = await res.json();
    setStatus(data.ok ? "iDoklad odpovídá." : data.error ?? "iDoklad není připojený.");
  }

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <div>
        <h1 className="serif text-4xl">Nastavení</h1>
        <p className="mt-2 text-ink-soft">
          Databáze je dbfx (schéma dph). Čtení obrázků jde přes Mac Vision na portu 3031.
        </p>
      </div>

      <form onSubmit={(e) => void save(e)} className="space-y-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Firma</h2>
        <p className="text-sm text-ink-soft">
          IČO, které vystavuje faktury. Tyto doklady jsou příjmy a DPH z nich se platí. Z ostatních
          dokladů se DPH odečte.
        </p>
        <Input
          label="IČO vystavitele"
          value={form.issuer_ico}
          onChange={(v) => setForm({ ...form, issuer_ico: v.replace(/\D/g, "").slice(0, 8) })}
        />
        <h2 className="serif pt-2 text-2xl">iDoklad API</h2>
        <p className="text-sm text-ink-soft">
          Klíče se negenerují v nápovědě API ani v Uživatelském účtu.
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
          <li>
            V iDokladu vlevo: <strong>Nastavení → Aplikace</strong>
          </li>
          <li>
            Záložka <strong>API</strong> — nahoře <strong>Klíče pro použití v API → Vygenerovat</strong>
          </li>
          <li>Client ID a Client Secret vložte sem. Potřebujete tarif Oblíbený nebo Prémiový.</li>
        </ol>
        <p className="text-sm text-ink-soft">
          <a
            href="https://www.idoklad.cz/podpora/nastaveni-aplikace-idoklad"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Oficiální postup v iDokladu
          </a>
        </p>
        <Input
          label="Client ID"
          value={form.idoklad_client_id}
          onChange={(v) => setForm({ ...form, idoklad_client_id: v })}
        />
        <Input
          label="Client Secret"
          type="password"
          value={form.idoklad_client_secret}
          onChange={(v) => setForm({ ...form, idoklad_client_secret: v })}
        />
        <h2 className="serif pt-2 text-2xl">AI dočištění OCR</h2>
        <Input
          label="Gemini API klíč"
          value={form.openai_api_key}
          onChange={(v) => setForm({ ...form, openai_api_key: v })}
        />
        <Input
          label="Base URL"
          value={form.openai_base_url}
          onChange={(v) => setForm({ ...form, openai_base_url: v })}
        />
        <Input
          label="Model"
          value={form.openai_model}
          onChange={(v) => setForm({ ...form, openai_model: v })}
        />
        <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm text-paper">
          Uložit
        </button>
        <button type="button" onClick={() => void ping()} className="ml-2 text-sm underline">
          Ověřit iDoklad
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Nové období</h2>
        <div className="flex gap-2">
          <input
            className="w-28 rounded-lg border border-line bg-paper px-3 py-2"
            value={form.year}
            onChange={(e) => setForm({ ...form, year: e.target.value })}
          />
          <input
            className="w-20 rounded-lg border border-line bg-paper px-3 py-2"
            value={form.month}
            onChange={(e) => setForm({ ...form, month: e.target.value })}
          />
          <button
            type="button"
            onClick={() => void addPeriod()}
            className="rounded-full border border-ink px-4 py-2 text-sm"
          >
            Přidat
          </button>
        </div>
      </div>
      <div className="space-y-3 rounded-2xl border border-stamp/40 bg-card p-5">
        <h2 className="serif text-2xl">Smazat data</h2>
        <p className="text-sm text-ink-soft">
          Smaže doklady, soubory a sestavy v tomto prostoru. Ostatní účty zůstanou. Období a nastavení
          zůstanou. Pak nahrajete doklady znovu.
        </p>
        <button
          type="button"
          onClick={() => void purgeAll()}
          className="rounded-full border border-stamp px-4 py-2 text-sm text-stamp"
        >
          Smazat všechny doklady
        </button>
      </div>
      {status && <p className="text-sm">{status}</p>}
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs uppercase tracking-wider text-muted">{label}</span>
      <input
        type={type}
        value={value}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2"
      />
    </label>
  );
}
