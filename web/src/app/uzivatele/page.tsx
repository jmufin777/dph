"use client";

import { useEffect, useState } from "react";

type User = { id: string; email: string; name: string | null; is_admin?: boolean; locked?: boolean };
type Workspace = { id: string; name: string; slug: string };
type Member = {
  workspace_id: string;
  workspace_name: string;
  user_id: string;
  email: string;
  name: string | null;
  role: string;
};

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [wsName, setWsName] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [shareWs, setShareWs] = useState("");

  async function load() {
    const res = await fetch("/api/admin");
    if (res.status === 403 || res.status === 401) {
      setStatus("Správu uživatelů má jen administrátor.");
      return;
    }
    const data = (await res.json()) as { users: User[]; workspaces: Workspace[]; members: Member[] };
    setUsers(data.users ?? []);
    setWorkspaces(data.workspaces ?? []);
    setMembers(data.members ?? []);
    if (!shareWs && data.workspaces?.[0]) setShareWs(data.workspaces[0].id);
  }

  useEffect(() => {
    void load();
  }, []);

  async function post(body: Record<string, unknown>, ok: string) {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as { error?: string };
    setStatus(res.ok ? ok : data.error ?? "Nepovedlo se.");
    if (res.ok) await load();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="serif text-4xl">Uživatelé</h1>
        <p className="mt-2 text-ink-soft">
          Účet se předem založí e-mailem. Data patří prostoru. Sdílení je 100 % daného prostoru — účetní
          vidí totéž, ale nezakládá uživatele. Správce určuje {""}
          <span className="text-ink">jmares666@gmail.com</span>.
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Nový uživatel</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className="rounded-lg border border-line bg-paper px-3 py-2"
            placeholder="e-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className="rounded-lg border border-line bg-paper px-3 py-2"
            placeholder="jméno"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="rounded-full bg-ink px-4 py-2 text-sm text-paper"
          onClick={() => void post({ action: "createUser", email, name }, "Uživatel je v evidenci.")}
        >
          Přidat e-mail
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Nový prostor</h2>
        <input
          className="w-full rounded-lg border border-line bg-paper px-3 py-2"
          placeholder="např. Firma Novák"
          value={wsName}
          onChange={(e) => setWsName(e.target.value)}
        />
        <button
          type="button"
          className="rounded-full border border-ink px-4 py-2 text-sm"
          onClick={() => void post({ action: "createWorkspace", name: wsName }, "Prostor je založený.")}
        >
          Založit prostor
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="serif text-2xl">Sdílení</h2>
        <p className="text-sm text-ink-soft">Přidejte e-mail do prostoru. Uvidí všechna jeho data.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            className="rounded-lg border border-line bg-paper px-3 py-2"
            value={shareWs}
            onChange={(e) => setShareWs(e.target.value)}
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <input
            className="rounded-lg border border-line bg-paper px-3 py-2"
            placeholder="e-mail"
            value={shareEmail}
            onChange={(e) => setShareEmail(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="rounded-full bg-ink px-4 py-2 text-sm text-paper"
          onClick={() =>
            void post(
              { action: "addMember", workspaceId: shareWs, email: shareEmail, role: "member" },
              "Prostor je sdílený.",
            )
          }
        >
          Sdílet prostor
        </button>
      </section>

      <section className="space-y-4">
        {workspaces.map((ws) => {
          const people = members.filter((m) => m.workspace_id === ws.id);
          return (
            <div key={ws.id} className="rounded-2xl border border-line bg-card p-5">
              <h2 className="serif text-2xl">{ws.name}</h2>
              <p className="text-xs uppercase tracking-wider text-muted">{ws.slug}</p>
              <ul className="mt-3 space-y-2 text-sm">
                {people.map((m) => (
                  <li key={`${m.workspace_id}-${m.user_id}`} className="flex items-center justify-between gap-3">
                    <span>
                      {m.email}
                      {m.name ? ` · ${m.name}` : ""}
                      <span className="text-muted"> · {m.role}</span>
                    </span>
                    <button
                      type="button"
                      className="text-stamp underline"
                      onClick={() =>
                        void post(
                          { action: "removeMember", workspaceId: m.workspace_id, userId: m.user_id },
                          "Přístup odebrán.",
                        )
                      }
                    >
                      Odebrat
                    </button>
                  </li>
                ))}
                {!people.length && <li className="text-ink-soft">Zatím bez členů.</li>}
              </ul>
            </div>
          );
        })}
      </section>

      {users.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="serif text-2xl">Správci</h2>
          <p className="text-sm text-ink-soft">
            Jen správce vidí tuhle stránku a zakládá účty. Účetní sem nesmí.
          </p>
          <ul className="space-y-2 text-sm">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3">
                <span>
                  {u.email}
                  {u.name ? ` · ${u.name}` : ""}
                  {u.is_admin ? <span className="text-muted"> · správce</span> : null}
                </span>
                {u.locked ? (
                  <span className="text-xs uppercase tracking-wider text-muted">trvalý</span>
                ) : (
                  <button
                    type="button"
                    className="underline"
                    onClick={() =>
                      void post(
                        { action: "setAdmin", userId: u.id, isAdmin: !u.is_admin },
                        u.is_admin ? "Správce odebrán." : "Správce určen.",
                      )
                    }
                  >
                    {u.is_admin ? "Odebrat správce" : "Určit správce"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {status && <p className="text-sm">{status}</p>}
    </div>
  );
}
