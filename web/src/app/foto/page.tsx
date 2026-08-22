import { CameraPanel } from "@/components/CameraPanel";

export default function FotoPage() {
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-stamp">Mobil</p>
        <h1 className="serif text-4xl">Fotit doklady</h1>
        <p className="mt-2 text-ink-soft">
          Přidejte si tuto stránku na plochu telefonu. Doklad zarovnejte do rámečku, můžete jich
          vyfotit víc a uložit najednou do aktuálního období.
        </p>
      </div>
      <CameraPanel />
    </div>
  );
}
