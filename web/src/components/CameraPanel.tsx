"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePeriod } from "./PeriodContext";

export function CameraPanel() {
  const { period, followPeriodId } = usePeriod();
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [shots, setShots] = useState<string[]>([]);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [kind, setKind] = useState<"issued" | "received">("received");

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startLive() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setLive(true);
    } catch {
      setMessage("Živá kamera není dostupná — použijte tlačítko fotoaparátu níže.");
    }
  }

  function capture() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    setShots((prev) => [...prev, canvas.toDataURL("image/jpeg", 0.92)]);
  }

  async function filesToShots(files: File[]) {
    const { prepareForUpload } = await import("@/lib/prepare-upload");
    const urls: string[] = [];
    for (const file of files) {
      const ready = await prepareForUpload(file);
      urls.push(URL.createObjectURL(ready));
    }
    setShots((prev) => [...prev, ...urls]);
  }

  async function saveAll() {
    if (!period || !shots.length) return;
    setBusy(true);
    setMessage(null);
    const created: string[] = [];
    try {
      for (const [i, dataUrl] of shots.entries()) {
        const blob = await (await fetch(dataUrl)).blob();
        const form = new FormData();
        form.set("periodId", period.id);
        form.set("source", "camera");
        form.set("kind", kind);
        form.set("skipOcr", "1");
        form.append("files", new File([blob], `foto-${i + 1}.jpg`, { type: "image/jpeg" }));
        const res = await fetch("/api/documents", { method: "POST", body: form });
        if (!res.ok) throw new Error("Uložení selhalo.");
        const data = (await res.json()) as { documents?: { id: string }[] };
        for (const doc of data.documents ?? []) created.push(doc.id);
      }
      let landed: string | null = null;
      for (const id of created) {
        const res = await fetch(`/api/documents/${id}/analyze`, { method: "POST" }).catch(() => null);
        const data = res
          ? ((await res.json().catch(() => ({}))) as { document?: { period_id?: string } })
          : {};
        if (data.document?.period_id) landed = data.document.period_id;
      }
      if (landed) await followPeriodId(landed);
      setShots([]);
      router.push("/");
    } catch (error) {
      setMessage(
        error instanceof TypeError
          ? "Spojení se přerušilo. Zkuste fotku znovu, ideálně po jedné."
          : error instanceof Error
            ? error.message
            : "Uložení selhalo.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl border border-ink bg-ink">
        <video ref={videoRef} playsInline muted className="aspect-[3/4] w-full object-cover" />
        {!live && (
          <div className="absolute inset-0 grid place-items-center text-paper/80">
            <p className="px-6 text-center text-sm">
              Na mobilu otevřete fotoaparát, nebo spusťte živý náhled.
            </p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-paper/70" />
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setKind("issued")}
          className={`rounded-full px-4 py-2 text-sm ${
            kind === "issued" ? "bg-stamp text-paper" : "border border-ink/20"
          }`}
        >
          Příjem
        </button>
        <button
          type="button"
          onClick={() => setKind("received")}
          className={`rounded-full px-4 py-2 text-sm ${
            kind === "received" ? "bg-ink text-paper" : "border border-ink/20"
          }`}
        >
          Nákup
        </button>
      </div>
      <p className="text-sm text-ink-soft">
        {kind === "issued"
          ? "Fotíte vydanou fakturu. DPH z ní se platí."
          : "Fotíte nákup. DPH se odečte od DPH z příjmů."}
      </p>

      <div className="flex flex-wrap gap-2">
        {!live ? (
          <button
            type="button"
            onClick={() => void startLive()}
            className="rounded-full bg-ink px-4 py-2 text-sm text-paper"
          >
            Živá kamera
          </button>
        ) : (
          <button
            type="button"
            onClick={capture}
            className="rounded-full bg-stamp px-5 py-2 text-sm text-paper"
          >
            Vyfotit
          </button>
        )}
        <label className="rounded-full border border-ink px-4 py-2 text-sm">
          Fotoaparát telefonu
          <input
            type="file"
            accept="image/*,.heic,.heif"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => {
              void filesToShots([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          disabled={!shots.length || busy}
          onClick={() => void saveAll()}
          className="ml-auto rounded-full bg-ledger px-4 py-2 text-sm text-paper disabled:opacity-40"
        >
          {busy ? "Ukládám…" : `Uložit ${shots.length}`}
        </button>
      </div>

      {message && <p className="text-sm text-stamp">{message}</p>}

      {shots.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {shots.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setShots((prev) => prev.filter((_, idx) => idx !== i))}
              className="overflow-hidden rounded-lg border border-line"
              title="Odebrat"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="aspect-[3/4] w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
