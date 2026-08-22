import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { existsSync } from "fs";
import { mkdir, writeFile, readFile, unlink } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { heicToJpegOnMac, looksLikeHeic } from "./heic";

const execFileAsync = promisify(execFile);

const defaultData =
  process.env.DATA_DIR ??
  (existsSync("/data") ? "/data" : path.join(process.cwd(), "data"));

export const DATA_DIR = defaultData;

export function absolutePath(rel: string) {
  if (path.isAbsolute(rel)) return rel;
  return path.join(DATA_DIR, rel);
}

export async function ensureDir(rel: string) {
  const full = absolutePath(rel);
  await mkdir(full, { recursive: true });
  return full;
}

export async function saveUpload(
  buffer: Buffer,
  ext: string,
  folder = "uploads",
  workspaceId?: string,
) {
  const id = randomUUID();
  const safeExt = ext.replace(/[^a-z0-9.]/gi, "").toLowerCase() || "bin";
  const dest = workspaceId ? path.join("workspaces", workspaceId, folder) : folder;
  const rel = path.join(dest, `${id}.${safeExt}`);
  await ensureDir(path.dirname(rel));
  await writeFile(absolutePath(rel), buffer);
  return rel;
}

export async function readStored(rel: string) {
  return readFile(absolutePath(rel));
}

export async function removeStored(rel: string | null | undefined) {
  if (!rel) return;
  try {
    await unlink(absolutePath(rel));
  } catch {
    // soubor už nemusí existovat
  }
}

export async function emptyFolder(rel: string) {
  const full = absolutePath(rel);
  if (!existsSync(full)) return;
  const { readdir } = await import("fs/promises");
  for (const name of await readdir(full)) {
    await unlink(path.join(full, name)).catch(() => undefined);
  }
}

async function decodeBuffer(buffer: Buffer, name = "", mime = "") {
  if (!looksLikeHeic(buffer, name, mime)) return buffer;
  try {
    return await sharp(buffer).rotate().toBuffer();
  } catch {
    return heicToJpegOnMac(buffer);
  }
}

export async function imageSize(buffer: Buffer, name = "", mime = "") {
  const decoded = await decodeBuffer(buffer, name, mime);
  const meta = await sharp(decoded).metadata();
  return { width: meta.width ?? null, height: meta.height ?? null };
}

export async function toJpeg(buffer: Buffer, maxEdge = 2200, name = "", mime = "") {
  const decoded = await decodeBuffer(buffer, name, mime);
  return sharp(decoded)
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

export async function thumbnail(buffer: Buffer, width = 420, name = "", mime = "") {
  const decoded = await decodeBuffer(buffer, name, mime);
  return sharp(decoded)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality: 78 })
    .toBuffer();
}

export async function rasterizePdf(buffer: Buffer) {
  const tmpDir = await ensureDir(path.join("tmp", randomUUID()));
  const pdfPath = path.join(tmpDir, "in.pdf");
  await writeFile(pdfPath, buffer);
  const prefix = path.join(tmpDir, "page");
  try {
    await execFileAsync("pdftoppm", ["-jpeg", "-r", "140", pdfPath, prefix]);
  } catch (error) {
    throw new Error(
      `Nelze převést PDF (chybí pdftoppm / poppler): ${error instanceof Error ? error.message : error}`,
    );
  }
  const { readdir } = await import("fs/promises");
  const files = (await readdir(tmpDir))
    .filter((name) => name.startsWith("page") && name.endsWith(".jpg"))
    .sort();
  const pages: Buffer[] = [];
  for (const name of files) {
    pages.push(await readFile(path.join(tmpDir, name)));
  }
  for (const name of ["in.pdf", ...files]) {
    await removeStored(path.join(tmpDir, name).replace(`${DATA_DIR}/`, ""));
  }
  return pages;
}

export function extensionFor(mime: string, fileName?: string | null) {
  if (fileName && fileName.includes(".")) {
    return fileName.split(".").pop()!.toLowerCase();
  }
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/heic" || mime === "image/heif") return "heic";
  return "jpg";
}
