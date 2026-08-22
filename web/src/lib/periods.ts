import { requireWorkspaceId } from "./access";
import { query, queryOne } from "./db";
import type { Period } from "./types";

export async function listPeriods() {
  const workspaceId = await requireWorkspaceId();
  return query<Period>(
    `select p.*,
            coalesce((select count(*) from dph.documents d where d.period_id = p.id), 0)::int as docs
       from dph.periods p
      where p.workspace_id = $1
      order by p.year desc, p.month desc`,
    [workspaceId],
  );
}

export async function getPeriod(id: string) {
  const workspaceId = await requireWorkspaceId();
  return queryOne<Period>("select * from dph.periods where id = $1 and workspace_id = $2", [
    id,
    workspaceId,
  ]);
}

export async function getOrCreatePeriod(year: number, month: number, workspaceId?: string) {
  const ws = workspaceId ?? (await requireWorkspaceId());
  const existing = await queryOne<Period>(
    "select * from dph.periods where workspace_id = $1 and year = $2 and month = $3",
    [ws, year, month],
  );
  if (existing) return existing;
  return queryOne<Period>(
    `insert into dph.periods (workspace_id, year, month) values ($1, $2, $3) returning *`,
    [ws, year, month],
  );
}

export async function ensureCurrentPeriod() {
  const now = new Date();
  return getOrCreatePeriod(now.getFullYear(), now.getMonth() + 1);
}

export function periodRange(year: number, month: number) {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = new Date(year, month, 0).getDate();
  const to = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  return { from, to };
}
