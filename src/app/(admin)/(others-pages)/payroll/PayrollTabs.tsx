"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wallet, Clock, Gift, ChevronLeft, ChevronRight, CalendarDays, ArrowLeft, RotateCcw } from "lucide-react";
import { usePayrollWeek } from "./PayrollWeekContext";

const PESTANAS_SEMANALES = [
  { href: "/payroll", label: "Resumen", icono: <Wallet className="size-4" /> },
  { href: "/payroll/asistencia", label: "Asistencia", icono: <Clock className="size-4" /> },
];

/**
 * Barra superior unificada de Nómina:
 * - Selector único de semana compartido entre Resumen y Asistencia (no hay que volver a moverlo al cambiar de tab).
 * - Tabs semanales (Resumen / Asistencia).
 * - Botón independiente de Bonos (catálogo de reglas, separado de las tabs semanales).
 */
export default function PayrollTabs() {
  const pathname = usePathname();
  const isBonos = pathname === "/payroll/bonos";
  const { weekLabel, isCurrentWeek, prevWeek, nextWeek, goToCurrentWeek } = usePayrollWeek();

  return (
    <div className="flex flex-col gap-3">
      {/* Fila superior: Selector único de semana + Botón separado de Bonos */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {isBonos ? (
          <Link
            href="/payroll"
            className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <ArrowLeft className="size-4" />
            Volver a Nómina semanal
          </Link>
        ) : (
          <div className="flex w-full sm:w-auto items-center gap-1.5">
            <button
              type="button"
              onClick={prevWeek}
              aria-label="Semana anterior"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:scale-95 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div className="flex h-10 flex-1 sm:flex-none sm:min-w-[230px] items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 text-xs sm:text-sm font-bold text-gray-800 shadow-2xs dark:border-gray-700 dark:bg-gray-900 dark:text-white">
              <CalendarDays className="h-4 w-4 shrink-0 text-brand-500" />
              <span className="truncate">{weekLabel}</span>
            </div>

            <button
              type="button"
              onClick={nextWeek}
              aria-label="Semana siguiente"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:scale-95 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            {!isCurrentWeek && (
              <button
                type="button"
                onClick={goToCurrentWeek}
                title="Volver a esta semana"
                aria-label="Volver a esta semana"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 active:scale-95 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-300"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Botón independiente para configurar reglas de Bonos */}
        <Link
          href="/payroll/bonos"
          aria-current={isBonos ? "page" : undefined}
          className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            isBonos
              ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500/70 dark:bg-brand-950/40 dark:text-brand-300"
              : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          }`}
        >
          <Gift className="size-4 text-brand-500" />
          <span>Reglas de bonos</span>
        </Link>
      </div>

      {/* Tabs semanales (Resumen y Asistencia comparten la semana seleccionada arriba) */}
      {!isBonos && (
        <nav className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
          {PESTANAS_SEMANALES.map((p) => {
            const activa = pathname === p.href;
            return (
              <Link
                key={p.href}
                href={p.href}
                aria-current={activa ? "page" : undefined}
                className={`flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors ${
                  activa
                    ? "bg-white text-gray-900 shadow-theme-xs dark:bg-white/10 dark:text-white"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                {p.icono}
                {p.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
