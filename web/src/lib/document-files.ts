export const MAX_FILE_BYTES = 200 * 1024 * 1024;
export const MAX_BATCH_BYTES = 200 * 1024 * 1024;

const SKIP_NAME =
  /^(?:\._.*|\.DS_Store|Thumbs\.db|desktop\.ini|\.localized|Icon\r)$/i;
const SKIP_PATH = /(?:^|\/)(?:__MACOSX|\.git|\.Trash|node_modules|\.Spotlight-V100)(?:\/|$)/i;
const DOC_EXT = /\.(pdf|png|jpe?g|webp|gif|tif?f|heic|heif)$/i;

export type PickedFile = {
  file: File;
  path: string;
};

export function isDocumentName(name: string, mime = "") {
  if (DOC_EXT.test(name)) return true;
  if (mime === "application/pdf") return true;
  if (mime.startsWith("image/")) return true;
  return false;
}

export function shouldSkipPath(path: string) {
  const base = path.split("/").pop() ?? path;
  if (SKIP_NAME.test(base)) return true;
  if (base.startsWith("._")) return true;
  if (SKIP_PATH.test(path)) return true;
  return false;
}

export function classifyUpload(name: string, mime: string, size: number, path = name) {
  if (shouldSkipPath(path)) return { ok: false as const, reason: "systémový soubor" };
  if (size <= 0) return { ok: false as const, reason: "prázdný soubor" };
  if (size > MAX_FILE_BYTES) return { ok: false as const, reason: "větší než 200 MB" };
  if (!isDocumentName(name, mime)) return { ok: false as const, reason: "není PDF ani fotka" };
  return { ok: true as const };
}

export function selectBatch(items: PickedFile[]) {
  const accepted: PickedFile[] = [];
  const skipped: { path: string; reason: string }[] = [];
  const ranked = [...items].sort((a, b) => {
    const ap = a.file.name.toLowerCase().endsWith(".pdf") ? 0 : 1;
    const bp = b.file.name.toLowerCase().endsWith(".pdf") ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return a.path.localeCompare(b.path, "cs");
  });

  let used = 0;
  for (const item of ranked) {
    const verdict = classifyUpload(item.file.name, item.file.type, item.file.size, item.path);
    if (!verdict.ok) {
      skipped.push({ path: item.path, reason: verdict.reason });
      continue;
    }
    if (used + item.file.size > MAX_BATCH_BYTES) {
      skipped.push({ path: item.path, reason: "přes limit 200 MB na dávku" });
      continue;
    }
    accepted.push(item);
    used += item.file.size;
  }
  return { accepted, skipped, bytes: used };
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
