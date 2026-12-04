"use client";

import { Suspense, useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "react-toastify";
import {
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Lock,
  History,
  CheckCircle2,
  AlertTriangle,
  User,
  FileText,
} from "lucide-react";

import { getCashCloseSummary } from "@/lib/prisma";
import {
  getCashCloseHistory,
  saveCashCloseAction,
  type CashCloseHistoryData,
} from "./actions";
import { useBusiness } from "@/context/BusinessContext";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import PageShell from "@/components/layout/PageShell";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import TextArea from "@/components/form/input/TextArea";

type Resumen = {
  openingDate: string | Date;
  closingDate: string | Date;
  cashExpected: number;
  cardTotal: number;
  transferTotal: number;
  totalSales: number;
  salesCount: number;
};

const money = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtDateTimeMx = (iso: string | Date) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};

function CashCloseContent() {
  const business = useBusiness();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "historial" ? "historial" : "actual";

  const [activeTab, setActiveTab] = useState<"actual" | "historial">(initialTab);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [historyData, setHistoryData] = useState<CashCloseHistoryData | null>(null);
  const [historyFilter, setHistoryFilter] = useState<"ALL" | "DIFF">("ALL");

  const [efectivoContado, setEfectivoContado] = useState("");
  const [notas, setNotas] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const cargarTodo = useCallback(async () => {
    if (!business?.id) return;
    setCargando(true);
    try {
      const [summaryRes, histRes] = await Promise.all([
        getCashCloseSummary(business.id),
        getCashCloseHistory(50),
      ]);
      setResumen(summaryRes as Resumen);
      setHistoryData(histRes);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo cargar el corte de caja.");
    } finally {
      setCargando(false);
    }
  }, [business?.id]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  usePullToRefresh(cargarTodo);

  useEffect(() => {
    if (searchParams.get("tab") === "historial") {
      setActiveTab("historial");
    }
  }, [searchParams]);

  const contado = efectivoContado === "" ? null : Number(efectivoContado);
  const diferencia = contado === null ? 0 : contado - (resumen?.cashExpected ?? 0);
  const falta = diferencia < -0.009;
  const sobra = diferencia > 0.009;

  const filteredHistory = useMemo(() => {
    const rows = historyData?.rows ?? [];
    if (historyFilter === "DIFF") {
      return rows.filter((r) => Math.abs(r.difference) >= 0.01);
    }
    return rows;
  }, [historyData, historyFilter]);

  const cerrarCaja = async () => {
    if (contado === null || Number.isNaN(contado)) {
      toast.error("Escribe cuánto efectivo contaste en la caja.");
      return;
    }
    if (!resumen) return;

    setGuardando(true);
    try {
      await saveCashCloseAction({
        cashActual: contado,
        notes: notas,
      });

      toast.success("Corte de caja guardado.");
      setEfectivoContado("");
      setNotas("");
      await cargarTodo();
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "No se pudo guardar el corte.");
    } finally {
      setGuardando(false);
    }
  };

  if (cargando && !resumen) {
    return <div className="py-12 text-center text-gray-500">Calculando ventas del turno...</div>;
  }

  return (
    <PageShell
      title="Corte de Caja"
      description={
        activeTab === "actual" && resumen
          ? `Turno abierto desde ${fmtDateTimeMx(resumen.openingDate)} · ${resumen.salesCount} ticket(s)`
          : "Registro histórico de cortes cerrados y diferencias de efectivo."
      }
      className="mx-auto max-w-2xl"
    >
      {/* Pestañas: Turno actual vs Historial */}
      <nav className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
        <button
          type="button"
          onClick={() => setActiveTab("actual")}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
            activeTab === "actual"
              ? "bg-white text-gray-900 shadow-theme-xs dark:bg-white/10 dark:text-white"
              : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
          }`}
        >
          <Lock className="size-4" />
          <span>Turno actual</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("historial")}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
            activeTab === "historial"
              ? "bg-white text-gray-900 shadow-theme-xs dark:bg-white/10 dark:text-white"
              : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
          }`}
        >
          <History className="size-4" />
          <span>Historial</span>
          {historyData && historyData.summary.totalCloses > 0 && (
            <span className="rounded-full bg-gray-200/80 px-2 py-0.5 text-[11px] font-bold text-gray-700 dark:bg-white/15 dark:text-gray-200">
              {historyData.summary.totalCloses}
            </span>
          )}
        </button>
      </nav>

      {activeTab === "actual" ? (
        !resumen ? (
          <div className="py-12 text-center text-gray-500">No hay datos del turno.</div>
        ) : (
          <div className="space-y-4">
            {/* Ingresos del turno */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { label: "Efectivo", valor: resumen.cashExpected, Icon: Banknote },
                { label: "Tarjeta", valor: resumen.cardTotal, Icon: CreditCard },
                { label: "Transferencia", valor: resumen.transferTotal, Icon: ArrowLeftRight },
              ].map(({ label, valor, Icon }) => (
                <div
                  key={label}
                  className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-white/3"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase text-gray-500">
                    <Icon className="size-4" /> {label}
                  </div>
                  <p className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                    {money(valor)}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-white/3">
              <span className="text-sm font-bold uppercase text-gray-500">Total del turno</span>
              <span className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
                {money(resumen.totalSales)}
              </span>
            </div>

            {/* Efectivo esperado en el cajón (100% de lo recibido en efectivo, sin descontar gastos) */}
            <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5 dark:border-brand-900/50 dark:bg-brand-900/15">
              <p className="text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                Efectivo esperado en el cajón
              </p>
              <p className="mt-1 text-4xl font-bold tabular-nums text-brand-700 dark:text-brand-300">
                {money(resumen.cashExpected)}
              </p>
              <p className="mt-1.5 text-xs text-brand-700/75 dark:text-brand-300/80">
                Corresponde al 100% del efectivo cobrado en el turno (no descuenta gastos).
              </p>
            </div>

            <div>
              <Label htmlFor="efectivo" className="mb-1.5">
                ¿Cuánto efectivo contaste físicamente?
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-gray-400">
                  $
                </span>
                <input
                  id="efectivo"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={efectivoContado}
                  onChange={(e) => setEfectivoContado(e.target.value)}
                  className="h-14 w-full rounded-xl border border-gray-300 bg-transparent pl-9 pr-4 text-2xl font-bold tabular-nums text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                />
              </div>
            </div>

            {contado !== null && (
              <div
                className={`rounded-2xl border p-4 ${
                  falta
                    ? "border-error-200 bg-error-50 text-error-700 dark:border-error-900/50 dark:bg-error-900/15 dark:text-error-400"
                    : sobra
                      ? "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-900/50 dark:bg-warning-900/15 dark:text-warning-400"
                      : "border-success-200 bg-success-50 text-success-700 dark:border-success-900/50 dark:bg-success-900/15 dark:text-success-400"
                }`}
              >
                <p className="flex items-center justify-between text-lg font-bold">
                  <span>Diferencia</span>
                  <span className="tabular-nums">{money(Math.abs(diferencia))}</span>
                </p>
                <p className="mt-1 text-sm opacity-80">
                  {falta && "Falta dinero en la caja (se notificará al dueño)."}
                  {sobra && "Sobra dinero en la caja (se notificará al dueño)."}
                  {!falta && !sobra && "Caja cuadrada."}
                </p>
              </div>
            )}

            <div>
              <Label htmlFor="notas" className="mb-1.5">
                Notas del corte (opcional)
              </Label>
              <TextArea
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                rows={2}
                placeholder="Ej. Se entregó ticket físico de garrafón $45, o motivo de faltante/sobrante..."
              />
            </div>

            <Button
              onClick={cerrarCaja}
              disabled={guardando || efectivoContado === ""}
              className="h-14 w-full text-base"
            >
              <Lock className="mr-2 size-4" />
              {guardando ? "Guardando..." : "Cerrar caja"}
            </Button>
          </div>
        )
      ) : (
        /* TAB: HISTORIAL DE CORTES ANTERIORES */
        <div className="space-y-4">
          {/* Resumen KPI solo para ADMIN */}
          {historyData?.isAdmin && historyData.summary.totalCloses > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/3">
                <p className="text-[11px] font-semibold text-gray-500">Cortes</p>
                <p className="mt-0.5 text-xl font-extrabold text-gray-900 dark:text-white">
                  {historyData.summary.totalCloses}
                </p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/3">
                <p className="text-[11px] font-semibold text-gray-500">Con diferencia</p>
                <p
                  className={`mt-0.5 text-xl font-extrabold ${
                    historyData.summary.withDifferenceCount > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {historyData.summary.withDifferenceCount}
                </p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/3">
                <p className="text-[11px] font-semibold text-gray-500">Balance dif.</p>
                <p
                  className={`mt-0.5 text-xl font-extrabold tabular-nums ${
                    historyData.summary.netDifference < -0.009
                      ? "text-red-600 dark:text-red-400"
                      : historyData.summary.netDifference > 0.009
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {historyData.summary.netDifference > 0 ? "+" : historyData.summary.netDifference < 0 ? "-" : ""}
                  {money(Math.abs(historyData.summary.netDifference))}
                </p>
              </div>
            </div>
          )}

          {/* Filtros rápidos */}
          {historyData && historyData.summary.totalCloses > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setHistoryFilter("ALL")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  historyFilter === "ALL"
                    ? "bg-brand-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                Todos ({historyData.summary.totalCloses})
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter("DIFF")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  historyFilter === "DIFF"
                    ? "bg-amber-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                Con diferencia ({historyData.summary.withDifferenceCount})
              </button>
            </div>
          )}

          {/* Lista de cortes */}
          {filteredHistory.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500 dark:border-white/10 dark:bg-white/3">
              {historyFilter === "DIFF"
                ? "No hay cortes con faltantes ni sobrantes. ¡Todo cuadrado!"
                : "Todavía no hay cortes de caja registrados."}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredHistory.map((row) => {
                const rowFalta = row.difference < -0.009;
                const rowSobra = row.difference > 0.009;
                const rowOk = !rowFalta && !rowSobra;

                return (
                  <div
                    key={row.id}
                    className="rounded-2xl border border-gray-200 bg-white p-4 space-y-3 shadow-2xs dark:border-white/10 dark:bg-white/3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                          Cierre · {fmtDateTimeMx(row.closingDate)}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                          Turno: {fmtDateTimeMx(row.openingDate)} → {fmtDateTimeMx(row.closingDate)}
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                          <User className="size-3.5 shrink-0" />
                          <span>{row.closedByName}</span>
                        </p>
                      </div>

                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${
                          rowFalta
                            ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                            : rowSobra
                              ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                        }`}
                      >
                        {rowOk ? (
                          <>
                            <CheckCircle2 className="size-3.5" />
                            Cuadrada
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="size-3.5" />
                            {rowFalta ? `Faltó ${money(Math.abs(row.difference))}` : `Sobró ${money(row.difference)}`}
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-gray-50 p-3 text-xs dark:bg-white/5">
                      <div>
                        <span className="text-gray-500 dark:text-gray-400">Esperado</span>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                          {money(row.cashExpected)}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-gray-500 dark:text-gray-400">Contado físico</span>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                          {money(row.cashActual)}
                        </p>
                      </div>
                    </div>

                    {row.notes && (
                      <div className="flex items-start gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                        <FileText className="mt-0.5 size-3.5 shrink-0 text-gray-400" />
                        <p className="italic">{row.notes}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}

export default function CashCloseScreen() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-gray-500">Cargando corte de caja...</div>}>
      <CashCloseContent />
    </Suspense>
  );
}
