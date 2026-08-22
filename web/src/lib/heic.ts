const VISION_URL = process.env.VISION_URL ?? "http://host.docker.internal:3031";

const HEIC_BRANDS = /ftyp(heic|heix|hevc|hevx|mif1|msf1|heim|heis)/i;

export function looksLikeHeic(buffer: Buffer, name = "", mime = "") {
  if (/heic|heif/i.test(mime)) return true;
  if (/\.hei[cf]$/i.test(name)) return true;
  if (buffer.length >= 12) {
    const brand = buffer.subarray(4, 12).toString("ascii");
    if (HEIC_BRANDS.test(brand)) return true;
  }
  return false;
}

export async function heicToJpegOnMac(buffer: Buffer) {
  const res = await fetch(`${VISION_URL.replace(/\/$/, "")}/convert`, {
    method: "POST",
    headers: {
      "content-type": "image/heic",
      "x-filename": "doklad.heic",
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(
      detail ||
        "Převod HEIC selhal. Na Macu musí běžet python3 vision/server.py (sips).",
    );
  }
  return Buffer.from(await res.arrayBuffer());
}
