"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import DateField from "@/components/form/DateField";
import { getRepartoSocias } from "../actions";
import type { RepartoReport } from "@/lib/reparto";
import {
  Users,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Receipt,
  Sparkles,
  AlertTriangle,
  Settings,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  Store,
} from "lucide-react";
import { toast } from "react-toastify";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";

const pesos = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function hoyMx() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function rangoPreset(tipo: "semana" | "quincena" | "mes") {
  const hoy = hoyMx();
  const [y, m, d] = hoy.split("-").map(Number);
  const mm = String(m).padStart(2, "0");

  if (tipo === "mes") {
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-${String(ultimo).padStart(2, "0")}` };
  }
  if (tipo === "quincena") {
    if (d <= 15) {
      return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-15` };
    }
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { desde: `${y}-${mm}-16`, hasta: `${y}-${mm}-${String(ultimo).padStart(2, "0")}` };
  }
  // Semana actual (lunes a domingo)
  const base = new Date(Date.UTC(y, m - 1, d));
  const dow = base.getUTCDay(); // 0 = dom
  const diffMon = dow === 0 ? -6 : 1 - dow;
  const lunes = new Date(base.getTime() + diffMon * 86400000);
  const domingo = new Date(lunes.getTime() + 6 * 86400000);
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  return { desde: fmt(lunes), hasta: fmt(domingo) };
}

const RENT_LABELS: Record<string, string> = {
  WEEKLY: "semanal",
  BIWEEKLY: "quincenal",
  MONTHLY: "mensual",
};

export default function RepartoClient() {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  useEffect(() => {
    const inicial = rangoPreset("mes");
    setDesde(inicial.desde);
    setHasta(inicial.hasta);
  }, []);
  const [preset, setPreset] = useState<"semana" | "quincena" | "mes" | "custom">("mes");
  const [reporte, setReporte] = useState<RepartoReport | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async (d: string, h: string) => {
    setCargando(true);
    try {
      const data = await getRepartoSocias(d, h);
      setReporte(data);
    } catch (e: any) {
      toast.error(e?.message || "No se pudo calcular el estado de cuenta.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (desde && hasta) cargar(desde, hasta);
  }, [desde, hasta, cargar]);

  usePullToRefresh(() => {
    if (desde && hasta) cargar(desde, hasta);
  });

  const aplicarPreset = (p: "semana" | "quincena" | "mes") => {
    const r = rangoPreset(p);
    setPreset(p);
    setDesde(r.desde);
    setHasta(r.hasta);
  };

  return (
    <PageShell
      title="Estado de Cuenta · Socias y Renta"
      description={
        reporte
          ? `${reporte.days} días · Productos en ${
              reporte.productRevenuePool === "SHARED_POOL" ? "fondo común" : "quien vendió"
            }`
          : "Ingresos netos, gastos compartidos y saldos por integrante"
      }
      actions={
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
          <div className="grid grid-cols-3 gap-1.5 sm:flex">
            {(
              [
                { id: "semana", label: "Semana" },
                { id: "quincena", label: "Quincena" },
                { id: "mes", label: "Mes" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => aplicarPreset(p.id)}
                className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  preset === p.id
                    ? "border-brand-500 bg-brand-500 text-white shadow-xs"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <DateField
              label="Desde"
              value={desde}
              onChange={(v) => {
                setPreset("custom");
                setDesde(v);
              }}
              containerClassName="sm:w-[145px]"
            />
            <DateField
              label="Hasta"
              value={hasta}
              onChange={(v) => {
                setPreset("custom");
                setHasta(v);
              }}
              containerClassName="sm:w-[145px]"
            />
          </div>
        </div>
      }
    >
      {cargando && !reporte ? (
        <div className="py-16 text-center text-sm text-gray-500 animate-pulse">
          Calculando estado de cuenta...
        </div>
      ) : !reporte ? null : (
        <div className="space-y-6">
          {/* Aviso si los porcentajes manuales no suman 100% */}
          {reporte.sharesSumWarning && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              <AlertTriangle className="size-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Los porcentajes manuales de socias no suman 100%</p>
                <p className="text-xs mt-0.5">
                  Se ajustaron proporcionalmente para este cálculo. Puedes revisarlos en{" "}
                  <Link href="/employees" className="underline font-bold">
                    Personal
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}

          {/* Resumen general del fondo común y gastos compartidos (2x2 móvil, 4 cols desktop) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Gastos compartidos</p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-red-600 dark:text-red-400 tabular-nums">
                {pesos(reporte.totals.sharedExpenses)}
              </p>
              <p className="mt-1 text-[11px] text-gray-400">
                Local: {pesos(reporte.totals.sharedExpensesFromSalon)} · Bolsa:{" "}
                {pesos(reporte.totals.sharedExpensesOutOfPocket)}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Fondo común (productos + rentas)</p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {pesos(reporte.totals.sharedPoolTotal)}
              </p>
              <p className="mt-1 text-[11px] text-gray-400">
                Prod: {pesos(reporte.totals.sharedProductPoolNet)} · Sillas:{" "}
                {pesos(reporte.totals.chairRentIncome)}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Servicios netos socias</p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-white tabular-nums">
                {pesos(reporte.totals.totalPartnerServicesNet)}
              </p>
              <p className="mt-1 text-[11px] text-gray-400">
                {reporte.partners.length} {reporte.partners.length === 1 ? "copropietaria" : "copropietarias"}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Sillas rentadas</p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {pesos(reporte.totals.chairRentIncome)}
              </p>
              <p className="mt-1 text-[11px] text-gray-400">
                {reporte.chairRentals.length}{" "}
                {reporte.chairRentals.length === 1 ? "integrante" : "integrantes"} en renta
              </p>
            </div>
          </div>

          {/* Estado guiado si aún no hay socias ni renta por silla */}
          {reporte.partners.length === 0 && reporte.chairRentals.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-white/2 p-6 sm:p-8 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400">
                <Users className="size-6" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                Configura tus Copropietarias o Sillas Rentadas
              </h3>
              <p className="mx-auto max-w-md text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                Actualmente tus {reporte.employeesCount} integrantes están como <strong>Empleada</strong> (nómina).
                Edita cada perfil en <strong>Personal</strong> y selecciona <strong>Copropietaria</strong> o{" "}
                <strong>Renta silla</strong> para ver aquí su estado de cuenta y reparto de gastos.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Link
                  href="/employees"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-bold text-white hover:bg-brand-600 transition-colors"
                >
                  <Users className="size-4" /> Ir a Personal
                </Link>
                <Link
                  href="/settings"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                >
                  <Settings className="size-4" /> Asignar Terminales
                </Link>
              </div>
            </div>
          )}

          {/* SECCIÓN 1: COPROPIETARIAS (PARTNER) */}
          {reporte.partners.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                  <Sparkles className="size-5 text-purple-500" />
                  Copropietarias ({reporte.partners.length})
                </h2>
                <Link
                  href="/employees"
                  className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  Ajustar %
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {reporte.partners.map((p) => {
                  const balancePositivo = p.expenseBalance > 0.01;
                  const balanceNegativo = p.expenseBalance < -0.01;
                  return (
                    <div
                      key={p.employeeId}
                      className="flex flex-col rounded-2xl border border-gray-200 bg-white shadow-xs overflow-hidden dark:border-gray-800 dark:bg-white/3"
                    >
                      {/* Encabezado socia */}
                      <div className="border-b border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-white/2 px-4 py-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-bold text-gray-900 dark:text-white">
                            {p.name}
                          </h3>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400">
                            {p.salesCount} {p.salesCount === 1 ? "cobro" : "cobros"}
                            {p.terminalNames.length > 0
                              ? ` · Terminal: ${p.terminalNames.join(", ")}`
                              : ""}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 tabular-nums">
                          {p.effectiveShare}%
                        </span>
                      </div>

                      {/* Utilidad neta destacada */}
                      <div className="p-4 space-y-3 flex-1">
                        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 p-3 text-center">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                            Utilidad neta de {p.name.split(" ")[0]}
                          </p>
                          <p className="mt-0.5 text-2xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {pesos(p.netProfit)}
                          </p>
                        </div>

                        {/* Desglose de ingresos por método */}
                        <div className="space-y-1.5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400">
                              <Banknote className="size-4 text-green-500" /> Efectivo
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                              {pesos(p.cash)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400">
                              <CreditCard className="size-4 text-blue-500" /> Tarjeta (neto MP)
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                              {pesos(p.cardNet)}
                            </span>
                          </div>
                          {p.mpFee > 0 && (
                            <div className="flex items-center justify-between text-xs text-orange-600 dark:text-orange-400 pl-5">
                              <span>Comisión MP descontada</span>
                              <span className="tabular-nums">-{pesos(p.mpFee)}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400">
                              <ArrowLeftRight className="size-4 text-violet-500" /> Transferencia
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                              {pesos(p.transfer)}
                            </span>
                          </div>
                          {p.sharedPoolIncomeShare > 0 && (
                            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 pt-1 border-t border-gray-100 dark:border-gray-800">
                              <span className="flex items-center gap-1.5 text-xs font-medium">
                                <Store className="size-3.5" /> + Parte fondo común ({p.effectiveShare}%)
                              </span>
                              <span className="font-bold tabular-nums">
                                +{pesos(p.sharedPoolIncomeShare)}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Gastos compartidos y balance de bolsa */}
                        <div className="rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 p-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between text-gray-600 dark:text-gray-300">
                            <span className="flex items-center gap-1.5">
                              <Receipt className="size-3.5 text-red-500" /> Su parte de gastos ({p.effectiveShare}%)
                            </span>
                            <span className="font-bold text-red-600 dark:text-red-400 tabular-nums">
                              -{pesos(p.expenseShare)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-gray-600 dark:text-gray-300">
                            <span>Ya pagó de su bolsa</span>
                            <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                              {pesos(p.paidOutOfPocket)}
                            </span>
                          </div>

                          <div
                            className={`mt-2 flex items-center justify-between rounded-lg px-2.5 py-2 font-bold ${
                              balancePositivo
                                ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                                : balanceNegativo
                                ? "bg-amber-100/80 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300"
                                : "bg-gray-200/70 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                            }`}
                          >
                            <span className="flex items-center gap-1">
                              {balancePositivo ? (
                                <>
                                  <ArrowDownLeft className="size-3.5" /> A reembolsar
                                </>
                              ) : balanceNegativo ? (
                                <>
                                  <ArrowUpRight className="size-3.5" /> Por aportar a gastos
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="size-3.5" /> Gastos a mano
                                </>
                              )}
                            </span>
                            <span className="tabular-nums">
                              {pesos(Math.abs(p.expenseBalance))}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECCIÓN 2: RENTA POR SILLA (CHAIR_RENTAL) */}
          {reporte.chairRentals.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                <Store className="size-5 text-amber-500" />
                Renta por Silla ({reporte.chairRentals.length})
              </h2>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {reporte.chairRentals.map((r) => (
                  <div
                    key={r.employeeId}
                    className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs space-y-3 dark:border-gray-800 dark:bg-white/3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-bold text-gray-900 dark:text-white">{r.name}</h3>
                        <p className="text-[11px] text-gray-500">
                          {r.salesCount} {r.salesCount === 1 ? "cobro" : "cobros"}
                          {r.chairRentAmount > 0
                            ? ` · ${pesos(r.chairRentAmount)} ${RENT_LABELS[r.chairRentPeriod] || ""}`
                            : ""}
                          {r.chairRentPercent > 0 ? ` · ${r.chairRentPercent}%` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                        Renta silla
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="rounded-xl bg-gray-50 dark:bg-gray-900/50 p-2.5">
                        <p className="text-[10px] uppercase font-semibold text-gray-500">Ventas netas</p>
                        <p className="text-base font-extrabold text-gray-900 dark:text-white tabular-nums">
                          {pesos(r.serviceNet + r.ownProductNet)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-2.5">
                        <p className="text-[10px] uppercase font-semibold text-amber-700 dark:text-amber-400">
                          Renta del periodo
                        </p>
                        <p className="text-base font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                          -{pesos(r.totalRentDue)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1 text-xs text-gray-600 dark:text-gray-400">
                      <div className="flex justify-between">
                        <span>Efectivo</span>
                        <span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">{pesos(r.cash)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Tarjeta (neto MP)</span>
                        <span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">{pesos(r.cardNet)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Transferencia</span>
                        <span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">{pesos(r.transfer)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2.5 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                      <span>Neto para ella</span>
                      <span className="tabular-nums">{pesos(r.netForStylist)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* SECCIÓN 3: DETALLE DE GASTOS COMPARTIDOS DEL PERIODO */}
          {reporte.sharedExpensesDetail.length > 0 && (
            <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-white/3">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Receipt className="size-4 text-brand-500" />
                  Gastos compartidos en este periodo ({reporte.sharedExpensesDetail.length})
                </h3>
                <Link
                  href="/dinero/gastos"
                  className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  Administrar gastos
                </Link>
              </div>
              {reporte.totals.sharedExpensesOutOfPocketUnassigned > 0 && (
                <p className="mb-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Hay {pesos(reporte.totals.sharedExpensesOutOfPocketUnassigned)} de gastos &laquo;De mi bolsa&raquo; sin persona asignada. Edítalos en Gastos para asignarlos a la socia que los pagó.
                </p>
              )}
              <ul className="divide-y divide-gray-100 dark:divide-gray-800 text-sm">
                {reporte.sharedExpensesDetail.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-gray-800 dark:text-white">
                        {g.concept}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {g.date} · {g.categoryName}
                        {g.source === "OWNER"
                          ? g.paidByName
                            ? ` · Pagó ${g.paidByName}`
                            : " · De bolsa (sin asignar)"
                          : g.source === "BANK"
                          ? " · Banco"
                          : " · Caja"}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-gray-900 dark:text-white tabular-nums">
                      {pesos(g.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </PageShell>
  );
}
