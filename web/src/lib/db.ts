import { Pool, type QueryResultRow } from "pg";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://cover:cover-dev-pass@127.0.0.1:5433/dbfx";

const globalForDb = globalThis as unknown as { dphPool?: Pool };

export const pool =
  globalForDb.dphPool ??
  new Pool({
    connectionString,
    max: 8,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.dphPool = pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  const result = await pool.query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
