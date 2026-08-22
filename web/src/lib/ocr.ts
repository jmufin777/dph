export type OcrLine = {
  text: string;
  confidence: number;
  bbox?: { x: number; y: number; w: number; h: number };
};

export type OcrResult = {
  text: string;
  lines: OcrLine[];
  engine: string;
};

const VISION_URL = process.env.VISION_URL ?? "http://host.docker.internal:3031";

function visionMime(buffer: Buffer, mime: string) {
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString() === "ftyp") {
    const brand = buffer.subarray(8, 12).toString();
    if (/heic|heix|mif1|msf1|hevc|heim/i.test(brand)) return "image/heic";
  }
  return mime;
}

export async function recognizeImage(buffer: Buffer, mime = "image/jpeg"): Promise<OcrResult> {
  const vision = await tryVision(buffer, visionMime(buffer, mime));
  if (vision) return vision;
  throw new Error(
    "Mac Vision OCR není dostupný. Spusťte na Macu `python3 vision/server.py` (port 3031).",
  );
}

async function tryVision(buffer: Buffer, mime: string): Promise<OcrResult | null> {
  try {
    const res = await fetch(`${VISION_URL.replace(/\/$/, "")}/ocr`, {
      method: "POST",
      headers: {
        "content-type": mime,
        "x-filename": mime.includes("heic") || mime.includes("heif") ? "doklad.heic" : "doklad.jpg",
      },
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(detail || `Vision HTTP ${res.status}`);
    }
    const data = (await res.json()) as OcrResult;
    return {
      text: data.text ?? "",
      lines: data.lines ?? [],
      engine: data.engine ?? "mac-vision",
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("Vision HTTP")) {
      throw error;
    }
    return null;
  }
}
