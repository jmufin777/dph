"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { verifyLogin } from "./actions";

function LoginForm() {
  const search = useSearchParams();
  const [email, setEmail] = useState(search.get("email") ?? "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const token = search.get("token");
    const fromLink = search.get("email");
    if (!token || !fromLink) return;
    setEmail(fromLink);
    setBusy(true);
    setStatus("Otevírám náhled…");
    void verifyLogin(fromLink, undefined, token).then((res) => {
      if (res?.error) {
        setBusy(false);
        setStatus("Odkaz už neplatí. Požádejte o nový kód.");
      }
    });
  }, [search]);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/auth/otp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json()) as { error?: string; message?: string };
    setBusy(false);
    if (!res.ok) {
      setStatus(data.error ?? "E-mail se nepodařilo odeslat.");
      return;
    }
    setSent(true);
    setStatus(data.message ?? "Kód je na cestě.");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const res = await verifyLogin(email, code);
    if (res?.error) {
      setBusy(false);
      setStatus(res.error);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <p className="text-xs uppercase tracking-[0.18em] text-stamp">Evidence DPH</p>
      <h1 className="serif mt-2 text-4xl">Přihlášení</h1>
      <p className="mt-3 text-ink-soft">
        Přístup mají jen předem založené e-maily. Pošleme šestimístný kód a odkaz do náhledu.
      </p>
      <form onSubmit={(e) => void (sent ? verify(e) : sendCode(e))} className="mt-8 space-y-4">
        <label className="block text-sm">
          <span className="text-xs uppercase tracking-wider text-muted">E-mail</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-card px-3 py-2"
            autoComplete="email"
          />
        </label>
        {sent && (
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-muted">Kód z e-mailu</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 tracking-[0.3em]"
            />
          </label>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-ink px-5 py-2 text-sm text-paper disabled:opacity-60"
        >
          {sent ? "Přihlásit" : "Poslat kód"}
        </button>
        {sent && (
          <button type="button" className="ml-3 text-sm underline" onClick={() => void sendCode()}>
            Poslat znovu
          </button>
        )}
      </form>
      {status && <p className="mt-4 text-sm text-ink-soft">{status}</p>}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
