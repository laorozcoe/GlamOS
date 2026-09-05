"use client";

import React, { useCallback, useEffect, useState } from "react";
import PageShell from "@/components/layout/PageShell";
import DateField from "@/components/form/DateField";
import { AlertTriangle, Banknote, CreditCard, ArrowLeftRight } from "lucide-react";
import { toast } from "react-toastify";
import { getResumenDinero } from "./actions";

const pesos = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

/** Primer y último día del mes en curso, que es el corte con que se piensa un gasto. */
function mesActual() {
  const hoy = new Date();
  const primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  const texto = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { desde: texto(primero), hasta: texto(ultimo) };
}

export default function ResumenClient() {
  const inicial = mesActual();
  const [desde, setDesde] = useState(inicial.desde);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [datos, setDatos] = useState<any>(null);
  const [cargando, setCargando] = useState(true);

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
    </PageShell>
  );
}
