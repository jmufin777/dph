import { LayoutEditor } from "@/components/LayoutEditor";

export default function SestavaPage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-stamp">Notability styl</p>
        <h1 className="serif text-4xl">Sestava dokladů</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          × odebere . Okraje označeného dokladu oříznou seznam a vypustí všechny zbytečnosti.
          Nadpis listu přetáhnete a změníte pořadí. Ctrl + kolečko zvětší místo
          pod kurzorem. Rozpis je malá tabulka DPH:
          příjmy | nákupy a dole součet.
        </p>
      </div>
      <LayoutEditor />
    </div>
  );
}
