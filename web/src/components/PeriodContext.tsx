"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Period } from "@/lib/types";

type Ctx = {
  periods: Period[];
  period: Period | null;
  setPeriodId: (id: string) => void;
  followPeriodId: (id: string | null | undefined) => Promise<void>;
  refresh: () => Promise<void>;
};

function periodDocs(period: Period) {
  return Number(period.docs ?? 0);
}

function pickPeriodId(periods: Period[], current: string | null) {
  if (current && periods.some((p) => p.id === current)) return current;
  const stored = typeof window !== "undefined" ? localStorage.getItem("dph-period") : null;
  const storedPeriod = periods.find((p) => p.id === stored);
  const withDocs = periods.filter((p) => periodDocs(p) > 0);
  if (storedPeriod && periodDocs(storedPeriod) > 0) return storedPeriod.id;
  if (withDocs.length) return withDocs[0].id;
  if (storedPeriod) return storedPeriod.id;
  return periods[0]?.id ?? null;
}

const PeriodContext = createContext<Ctx | null>(null);

export function PeriodProvider({ children }: { children: React.ReactNode }) {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodId, setPeriodIdState] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/periods");
    const data = (await res.json()) as { periods: Period[] };
    setPeriods(data.periods);
    setPeriodIdState((current) => pickPeriodId(data.periods, current));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setPeriodId = useCallback((id: string) => {
    localStorage.setItem("dph-period", id);
    setPeriodIdState(id);
  }, []);

  const followPeriodId = useCallback(
    async (id: string | null | undefined) => {
      await refresh();
      if (id) setPeriodId(id);
    },
    [refresh, setPeriodId],
  );

  const period = useMemo(
    () => periods.find((p) => p.id === periodId) ?? null,
    [periods, periodId],
  );

  return (
    <PeriodContext.Provider value={{ periods, period, setPeriodId, followPeriodId, refresh }}>
      {children}
    </PeriodContext.Provider>
  );
}

export function usePeriod() {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error("usePeriod mimo provider");
  return ctx;
}
