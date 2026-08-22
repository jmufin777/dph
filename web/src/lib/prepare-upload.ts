import {
  MAX_FILE_BYTES,
  type PickedFile,
  selectBatch,
} from "./document-files";

const MAX_EDGE = 2200;
const JPEG_QUALITY = 0.86;

function isPdf(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function isHeicFile(file: File) {
  return /heic|heif/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

async function heicToJpegFile(file: File) {
  const { heicTo, isHeic } = await import("heic-to/next");
  if (!isHeicFile(file) && !(await isHeic(file))) {
    throw new Error("Soubor není HEIC");
  }
  const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.86 });
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

async function compressImage(file: File) {
  let source = file;
  if (isHeicFile(file)) {
    try {
      source = await heicToJpegFile(file);
    } catch {
      // Safari umí HEIC nativně; Chrome potřebuje WASM výše.
    }
  }
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas není dostupný");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("JPEG se nepodařilo vytvořit"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
  const name = source.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}

export async function prepareForUpload(file: File) {
  if (isPdf(file)) {
    if (file.size > MAX_FILE_BYTES) {
      throw new Error(`${file.name}: PDF je větší než 200 MB`);
    }
    return file;
  }
  try {
    return await compressImage(file);
  } catch {
    if (isHeicFile(file)) {
      try {
        return await heicToJpegFile(file);
      } catch {
        return file;
      }
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new Error(`${file.name}: soubor je větší než 200 MB`);
    }
    return file;
  }
}

function asPicked(file: File, path?: string): PickedFile {
  const relative = path || file.webkitRelativePath || file.name;
  return { file, path: relative.replace(/^\//, "") };
}

async function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch.length) break;
    all.push(...batch);
  }
  return all;
}

async function walkEntry(entry: FileSystemEntry, out: PickedFile[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => {
      (entry as FileSystemFileEntry).file(resolve, reject);
    });
    out.push(asPicked(file, entry.fullPath));
    return;
  }
  if (entry.isDirectory) {
    const children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of children) await walkEntry(child, out);
  }
}

export async function collectFromDrop(transfer: DataTransfer | null) {
  if (!transfer) return selectBatch([]);
  const items = [...transfer.items];
  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));

  const picked: PickedFile[] = [];
  if (entries.length) {
    for (const entry of entries) await walkEntry(entry, picked);
  } else {
    for (const file of transfer.files) picked.push(asPicked(file));
  }
  return selectBatch(picked);
}

export function collectFromList(list: FileList | File[] | null | undefined) {
  const picked = [...(list ?? [])].map((file) => asPicked(file));
  return selectBatch(picked);
}

export { selectBatch, formatBytes } from "./document-files";
export type { PickedFile } from "./document-files";
