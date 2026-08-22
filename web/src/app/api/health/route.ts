import { queryOne } from "@/lib/db";

export async function GET() {
  try {
    const row = await queryOne<{ ok: number }>("select 1 as ok");
    return Response.json({ ok: true, db: Boolean(row) });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "db" },
      { status: 500 },
    );
  }
}
