"use client";

import React, { useCallback, useEffect, useState } from "react";
import PageShell from "@/components/layout/PageShell";
import DateField from "@/components/form/DateField";
import { AlertTriangle, Banknote, CreditCard, ArrowLeftRight, Clock, ChevronRight } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { toast } from "react-toastify";
import { getResumenDinero, getAnticiposPendientes } from "./actions";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";

const pesos = (n: number) =>
  `$${Math.round(Number(n || 0)).toLocaleString("en-US")}`;

/** Primer y último día del mes en curso en calendario de México (evita desfase SSR vs cliente). */
function mesActual() {
  const hoyMx = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const [y, m] = hoyMx.split("-").map(Number);
  const mm = String(m).padStart(2, "0");
  const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    desde: `${y}-${mm}-01`,
    hasta: `${y}-${mm}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

export default function ResumenClient() {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [datos, setDatos] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [anticipos, setAnticipos] = useState<any>(null);
  const [verAnticipos, setVerAnticipos] = useState(false);

  useEffect(() => {
    const inicial = mesActual();
    setDesde(inicial.desde);
    setHasta(inicial.hasta);
  }, []);

  const cargar = useCallback(async (d: string, h: string) => {
    setCargando(true);
    try {
      setDatos(await getResumenDinero(d, h));
    } catch (e: any) {
      toast.error(e?.message || "No se pudo cargar el resumen.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (desde && hasta) cargar(desde, hasta);
  }, [desde, hasta, cargar]);

  // Los anticipos pendientes son un saldo de hoy, no del periodo: se cargan
  // una sola vez y no dependen de las fechas de arriba.
  useEffect(() => {
    getAnticiposPendientes()
      .then(setAnticipos)
      .catch(() => setAnticipos(null));
  }, []);

  usePullToRefresh(() => {
    if (desde && hasta) cargar(desde, hasta);
    getAnticiposPendientes()
      .then(setAnticipos)
      .catch(() => setAnticipos(null));
  });

  const utilidad = datos?.utilidad ?? 0;
  const positiva = utilidad >= 0;
  const maxCategoria = Math.max(1, ...(datos?.porCategoria ?? []).map((c: any) => c.monto));

  return (
    <PageShell
      title="Resumen del periodo"
      description="Lo que entró, lo que salió y lo que quedó."
      actions={
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <DateField label="Desde" value={desde} onChange={setDesde} containerClassName="sm:w-[170px]" />
          <DateField label="Hasta" value={hasta} onChange={setHasta} containerClassName="sm:w-[170px]" />
        </div>
      }
    >
      {cargando && !datos ? (
        <p className="py-10 text-center text-gray-500">Calculando…</p>
      ) : (
        <div className="flex flex-col gap-6">
          {/* La utilidad es la respuesta; lo demás es cómo se llegó a ella. */}
          <div className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-white/10 dark:bg-white/3">
            <p className="text-sm text-gray-500">Utilidad del periodo</p>
            <p
              className={`mt-1 text-4xl font-bold tabular-nums ${
                positiva ? "text-gray-900 dark:text-white" : "text-red-600 dark:text-red-400"
              }`}
            >
              {pesos(utilidad)}
            </p>
            <p className="mt-2 text-sm text-gray-500">
              {pesos(datos.ingresos)} de ventas, menos {pesos(datos.gastos)} de gastos y{" "}
              {pesos(datos.nomina)} de nómina.
            </p>

            {datos.semanasSinCerrar > 0 && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-amber-50 p-3 dark:bg-amber-900/20">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  {datos.semanasSinCerrar === 1
                    ? "Hay 1 semana sin cerrar en la nómina"
                    : `Hay ${datos.semanasSinCerrar} semanas sin cerrar en la nómina`}
                  , así que su costo de personal todavía no está aquí. La utilidad real es menor.
                </p>
              </div>
            )}
          </div>

          {/* Dinero que ya esta en el salon pero todavia no es ingreso. El
              efectivo importa doble: esta en el cajon y al contar la caja
              parece sobrante si no se sabe de quien es. */}
          {anticipos && anticipos.total > 0 && (
            <button
              onClick={() => setVerAnticipos(true)}
              className="flex w-full items-center gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left transition-colors hover:bg-amber-100 dark:border-amber-900/40 dark:bg-amber-900/20 dark:hover:bg-amber-900/30"
            >
              <Clock className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {pesos(anticipos.total)} en anticipos por aplicar
                </p>
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  {anticipos.efectivo > 0
                    ? `${pesos(anticipos.efectivo)} de eso es efectivo que está en la caja. `
                    : ""}
                  Todavía no cuenta como ingreso: el servicio no se ha dado.
                  {anticipos.vencidos > 0 &&
                    ` ${anticipos.vencidos} ${anticipos.vencidos === 1 ? "cita ya pasó" : "citas ya pasaron"} sin cobrarse.`}
                </p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            </button>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { etiqueta: "Ventas cobradas", valor: datos.ingresos, pie: `${datos.ventasCount} tickets` },
              { etiqueta: "Gastos", valor: datos.gastos, pie: "capturados en el periodo" },
              { etiqueta: "Nómina pagada", valor: datos.nomina, pie: "de semanas cerradas" },
            ].map((t) => (
              <div
                key={t.etiqueta}
                className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-white/3"
              >
                <p className="text-xs text-gray-500">{t.etiqueta}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-white">
                  {pesos(t.valor)}
                </p>
                <p className="mt-0.5 text-xs text-gray-400">{t.pie}</p>
              </div>
            ))}
          </div>

          {/* Como entro. El corte de caja responde esto por turno; aqui por
              periodo, que es la pregunta cuando se revisa el mes. */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-white/3">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold text-gray-800 dark:text-white/90">Cómo entró el dinero</h3>
              <span className="text-sm text-gray-500">
                {pesos(datos.recibido)} recibidos en el periodo
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { etiqueta: "Efectivo", valor: datos.porMetodo.efectivo, Icono: Banknote, pie: "en el cajón" },
                { etiqueta: "Tarjeta", valor: datos.porMetodo.tarjeta, Icono: CreditCard, pie: "lo deposita MercadoPago" },
                { etiqueta: "Transferencia", valor: datos.porMetodo.transferencia, Icono: ArrowLeftRight, pie: "directo a tu cuenta" },
              ].map((m) => (
                <div key={m.etiqueta} className="rounded-lg bg-gray-50 p-3 dark:bg-white/5">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500">
                    <m.Icono className="size-3.5" />
                    {m.etiqueta}
                  </div>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                    {pesos(m.valor)}
                  </p>
                  <p className="text-xs text-gray-400">{m.pie}</p>
                </div>
              ))}
            </div>

            {Math.abs(datos.recibido - datos.ingresos) > 1 && (
              <p className="mt-3 text-xs text-gray-400">
                Entraron {pesos(datos.recibido)} y las ventas del periodo suman {pesos(datos.ingresos)}.
                La diferencia son anticipos: dinero que se cobró en un mes por un servicio de otro.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-white/3">
            <h3 className="mb-4 font-semibold text-gray-800 dark:text-white/90">En qué se fue el dinero</h3>
            {datos.porCategoria.length === 0 ? (
              <p className="py-4 text-sm text-gray-500">
                No hay gastos capturados en este periodo.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {datos.porCategoria.map((c: any) => (
                  <div key={c.nombre} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-gray-700 dark:text-gray-300">{c.nombre}</span>
                      <span className="font-semibold tabular-nums text-gray-900 dark:text-white">
                        {pesos(c.monto)}
                      </span>
                    </div>
                    {/* La barra es comparativa, no un porcentaje del total. */}
                    <div className="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-brand-500"
                        style={{ width: `${Math.max(3, (c.monto / maxCategoria) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-gray-400">
            Los ingresos son las ventas cobradas en el periodo. Un anticipo por un servicio de otro mes
            no cuenta aquí todavía: cuenta el día que se da el servicio. El corte de caja sí mira los
            pagos, porque ahí la pregunta es cuánto dinero hay en el cajón.
          </p>
        </div>
      )}

      <Modal isOpen={verAnticipos} onClose={() => setVerAnticipos(false)} size="lg" className="p-0">
        <div className="w-full">
          <div className="border-b border-gray-200 px-5 pb-4 pr-16 pt-5 dark:border-gray-800 sm:px-6 sm:pr-20 sm:pt-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Anticipos por aplicar</h3>
            <p className="mt-0.5 text-sm text-gray-500">
              Dinero recibido cuyo servicio todavía no se da. Cada uno se convierte en ingreso la
              semana de su cita.
            </p>
          </div>

          <div className="max-h-[60svh] overflow-y-auto p-5 sm:p-6">
            <div className="flex flex-col gap-3">
              {(anticipos?.detalle ?? []).map((a: any) => (
                <div
                  key={a.saleId}
                  className={`rounded-lg border p-3 ${
                    a.vencida
                      ? "border-amber-300 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-900/10"
                      : "border-gray-200 dark:border-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 dark:text-white">{a.cliente}</p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        Folio #{a.folio} ·{" "}
                        {a.metodos.map((m: string) =>
                          m === "CASH" ? "efectivo" : m === "CARD" ? "tarjeta" : "transferencia"
                        ).join(" y ")}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-gray-900 dark:text-white">
                      {pesos(a.anticipado)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                    <span>
                      Cita:{" "}
                      {new Date(a.fechaCita).toLocaleDateString("es-MX", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                    <span className="text-gray-300">·</span>
                    <span>
                      Semana del{" "}
                      {new Date(a.semanaInicio).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}
                      {" al "}
                      {new Date(a.semanaFin).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}
                    </span>
                    {a.vencida && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold uppercase text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        ya pasó
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-5 text-xs text-gray-400">
              Si la clienta no llega y decides quedarte el anticipo, se registra como ingreso de la
              semana de su cita — que es la semana a la que este dinero ya pertenecía. Eso se hace
              desde la cita, al cancelarla.
            </p>

            <div className="mt-5 flex justify-end">
              <Button variant="outline" onClick={() => setVerAnticipos(false)}>
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
