"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useBusiness } from "@/context/BusinessContext";
import { aTextoFecha, deTextoFecha, rangoSemana } from "@/lib/periodo";

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const MONTHS_SHORT = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
] as const;

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0) + delta * 86400000);
  return dt.toISOString().slice(0, 10);
}

function formatYmdShort(ymd: string): { dow: string; day: number; month: string } {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return {
    dow: WEEKDAY_SHORT[dt.getUTCDay()],
    day: dt.getUTCDate(),
    month: MONTHS_SHORT[dt.getUTCMonth()],
  };
}

export interface PayrollWeekContextValue {
  refDateYmd: string;
  refDateISO: string;
  weekStartYmd: string;
  weekEndYmd: string;
  todayYmd: string;
  isCurrentWeek: boolean;
  weekLabel: string;
  prevWeek: () => void;
  nextWeek: () => void;
  goToCurrentWeek: () => void;
}

const PayrollWeekContext = createContext<PayrollWeekContextValue | null>(null);

export function PayrollWeekProvider({ children }: { children: React.ReactNode }) {
  const business = useBusiness();
  const weekStartDay = Number((business as any)?.weekStartDay ?? 1);
  const [todayYmd, setTodayYmd] = useState<string>("");
  const [refDateYmd, setRefDateYmd] = useState<string>("");

  useEffect(() => {
    const today = aTextoFecha(new Date());
    setTodayYmd(today);
    setRefDateYmd((prev) => prev || today);
  }, []);

  const value = useMemo<PayrollWeekContextValue>(() => {
    if (!refDateYmd) {
      return {
        refDateYmd: "",
        refDateISO: "",
        weekStartYmd: "",
        weekEndYmd: "",
        todayYmd: "",
        isCurrentWeek: true,
        weekLabel: "Cargando...",
        prevWeek: () => {},
        nextWeek: () => {},
        goToCurrentWeek: () => {},
      };
    }

    const refDate = deTextoFecha(refDateYmd);
    const { inicio, fin } = rangoSemana(refDate, weekStartDay);
    const weekStartYmd = aTextoFecha(inicio);
    const weekEndYmd = aTextoFecha(fin);
    const isCurrentWeek = !todayYmd || (todayYmd >= weekStartYmd && todayYmd <= weekEndYmd);

    const a = formatYmdShort(weekStartYmd);
    const b = formatYmdShort(weekEndYmd);
    const weekLabel =
      a.month === b.month
        ? `${a.dow} ${a.day} – ${b.dow} ${b.day} ${b.month}`
        : `${a.dow} ${a.day} ${a.month} – ${b.dow} ${b.day} ${b.month}`;

    return {
      refDateYmd,
      refDateISO: refDate.toISOString(),
      weekStartYmd,
      weekEndYmd,
      todayYmd,
      isCurrentWeek,
      weekLabel,
      prevWeek: () => setRefDateYmd((cur) => (cur ? addDaysYmd(cur, -7) : cur)),
      nextWeek: () => setRefDateYmd((cur) => (cur ? addDaysYmd(cur, 7) : cur)),
      goToCurrentWeek: () => setRefDateYmd(todayYmd),
    };
  }, [refDateYmd, weekStartDay, todayYmd]);

  return (
    <PayrollWeekContext.Provider value={value}>
      {children}
    </PayrollWeekContext.Provider>
  );
}

export function usePayrollWeek(): PayrollWeekContextValue {
  const ctx = useContext(PayrollWeekContext);
  if (!ctx) {
    throw new Error("usePayrollWeek debe usarse dentro de PayrollWeekProvider");
  }
  return ctx;
}
