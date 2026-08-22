"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logoutAction } from "@/app/prihlaseni/actions";
import { PeriodProvider, usePeriod } from "./PeriodContext";
import { periodLabel } from "@/lib/format";

const NAV = [
  { href: "/", label: "Přehled" },
  { href: "/nahrat", label: "Nahrát" },
  { href: "/foto", label: "Foto" },
  { href: "/sestava", label: "Sestava" },
  { href: "/idoklad", label: "iDoklad" },
];

type Me = {
  email: string;
  requireAuth: boolean;
  isAdmin: boolean;
  workspace: { id: string; name: string } | null;
  workspaces: { id: string; name: string }[];
};

function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { periods, period, setPeriodId } = usePeriod();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    void fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data));
  }, []);

  async function switchWorkspace(id: string) {
    await fetch("/api/auth/workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId: id }),
    });
    localStorage.removeItem("dph-period");
    window.location.reload();
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link href="/" className="serif text-2xl tracking-tight">
            DPH
          </Link>
          <nav className="hidden md:flex items-center gap-1 text-sm">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-3 py-1.5 ${
                  pathname === item.href
                    ? "bg-ink text-paper"
                    : "text-ink-soft hover:bg-paper-deep"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/nastaveni"
              className={`rounded-full px-3 py-1.5 ${
                pathname === "/nastaveni"
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-paper-deep"
              }`}
            >
              Nastavení
            </Link>
            {me?.isAdmin && (
              <Link
                href="/uzivatele"
                className={`rounded-full px-3 py-1.5 ${
                  pathname === "/uzivatele"
                    ? "bg-ink text-paper"
                    : "text-ink-soft hover:bg-paper-deep"
                }`}
              >
                Uživatelé
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {me && me.workspaces.length > 1 && (
              <select
                className="max-w-[10rem] rounded-full border border-line bg-card px-3 py-1.5 text-sm"
                value={me.workspace?.id ?? ""}
                onChange={(e) => void switchWorkspace(e.target.value)}
              >
                {me.workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="rounded-full border border-line bg-card px-3 py-1.5 text-sm"
              value={period?.id ?? ""}
              onChange={(e) => setPeriodId(e.target.value)}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p.year, p.month)}
                  {Number(p.docs) > 0 ? ` · ${p.docs}` : ""}
                </option>
              ))}
            </select>
            {me?.requireAuth && (
              <button
                type="button"
                className="hidden text-xs text-ink-soft underline sm:inline"
                onClick={() => void logoutAction()}
              >
                Odhlásit
              </button>
            )}
          </div>
        </div>
        {me?.workspace && (
          <div className="mx-auto max-w-6xl px-4 pb-2 text-xs text-muted">
            {me.workspace.name}
            {me.email ? ` · ${me.email}` : ""}
            {!me.requireAuth ? " · testovací prostor" : ""}
          </div>
        )}
      </header>

      <main
        className={`mx-auto w-full flex-1 px-4 py-6 pb-24 md:pb-10 ${
          pathname === "/sestava" ? "max-w-none" : "max-w-6xl"
        }`}
      >
        {children}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 border-t border-line bg-card md:hidden">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`py-3 text-center text-xs ${
              pathname === item.href ? "text-stamp font-semibold" : "text-ink-soft"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/prihlaseni") return <>{children}</>;
  return (
    <PeriodProvider>
      <ShellInner>{children}</ShellInner>
    </PeriodProvider>
  );
}
