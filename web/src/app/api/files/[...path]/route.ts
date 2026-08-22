import { apiAccess } from "@/lib/access";
import { fileBelongsToWorkspace } from "@/lib/documents";
import { absolutePath } from "@/lib/storage";
import { readFile } from "fs/promises";
import path from "path";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".webp": "image/webp",
};

export async function GET(_request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const gate = await apiAccess();
  if (!gate.ok) return gate.response;
  const { path: parts } = await ctx.params;
  const rel = parts.join("/");
  if (rel.includes("..")) return new Response("Forbidden", { status: 403 });
  if (!(await fileBelongsToWorkspace(rel))) return new Response("Not found", { status: 404 });
  try {
    const buf = await readFile(absolutePath(rel));
    const ext = path.extname(rel).toLowerCase();
    return new Response(buf, {
      headers: {
        "content-type": MIME[ext] ?? "application/octet-stream",
        "cache-control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
