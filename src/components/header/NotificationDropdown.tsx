"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import {
  getAvisos,
  marcarAvisoLeido,
  marcarTodosLeidos,
  type AvisoEnPantalla,
} from "@/app/(admin)/(others-pages)/avisos/actions";

/**
 * La campana.
 *
 * El color no es decoracion: es lo que deja leer la lista de un vistazo sin
 * abrir cada renglon. Ambar espera algo de ti, rojo salio mal, azul te informa,
 * gris lo hizo el sistema solo.
 */
const ESTILO: Record<string, { punto: string; texto: string; etiqueta: string }> = {
  SOLICITUD: {
    punto: "bg-amber-500",
    texto: "text-amber-700 dark:text-amber-400",
    etiqueta: "Solicitud",
  },
  ALERTA: {
    punto: "bg-red-500",
    texto: "text-red-700 dark:text-red-400",
    etiqueta: "Alerta",
  },
  AVISO: {
    punto: "bg-blue-500",
    texto: "text-blue-700 dark:text-blue-400",
    etiqueta: "Aviso",
  },
  SISTEMA: {
    punto: "bg-gray-400",
    texto: "text-gray-600 dark:text-gray-400",
    etiqueta: "Sistema",
  },
};

/** "hace 5 min", "ayer". Un timestamp completo en una lista corta es ruido. */
function hace(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias === 1) return "ayer";
  if (dias < 7) return `hace ${dias} días`;
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

export default function NotificationDropdown() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [avisos, setAvisos] = useState<AvisoEnPantalla[]>([]);
  const [noLeidos, setNoLeidos] = useState(0);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await getAvisos();
      setAvisos(r.avisos);
      setNoLeidos(r.noLeidos);
    } catch {
      // Sin sesion o sin membresia en este salon: la campana simplemente no
      // tiene nada que mostrar. No es un error que valga interrumpir a nadie.
    }
  }, []);

  // Se refresca sola cada minuto, pero solo con la pestaña a la vista: un
  // navegador con la agenda abierta toda la tarde en segundo plano no tiene
  // por que seguir preguntando.
  useEffect(() => {
    cargar();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") cargar();
    }, 60000);
    return () => clearInterval(id);
  }, [cargar]);

  usePullToRefresh(cargar);

  const abrir = async () => {
    const abriendo = !isOpen;
    setIsOpen(abriendo);
    if (abriendo) {
      setCargando(true);
      await cargar();
      setCargando(false);
    }
  };

  const cerrar = () => setIsOpen(false);

  const abrirAviso = async (aviso: AvisoEnPantalla) => {
    cerrar();
    if (!aviso.leido) {
      // Optimista: el renglon se apaga al instante y el contador baja. Si el
      // servidor falla, el proximo refresco lo devuelve a no leido.
      setAvisos((prev) =>
        prev.map((a) => (a.id === aviso.id ? { ...a, leido: true } : a))
      );
      setNoLeidos((n) => Math.max(0, n - 1));
      await marcarAvisoLeido(aviso.id).catch(() => {});
    }
    if (aviso.href) {
      if (aviso.href.startsWith("/calendar")) {
        try {
          const parsed = new URL(aviso.href, window.location.origin);
          const citaId = parsed.searchParams.get("cita");
          const fecha = parsed.searchParams.get("fecha");
          if (citaId || fecha) {
            window.dispatchEvent(
              new CustomEvent("glamos:openAppointment", {
                detail: { citaId, fecha },
              })
            );
          }
        } catch {}
      }
      router.push(aviso.href);
    }
  };

  const leerTodo = async () => {
    setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
    setNoLeidos(0);
    await marcarTodosLeidos().catch(() => {});
  };

  return (
    <div className="relative">
      <button
        onClick={abrir}
        aria-label={noLeidos > 0 ? `${noLeidos} avisos sin leer` : "Avisos"}
        className="relative dropdown-toggle flex items-center justify-center text-gray-500 transition-colors bg-white border border-gray-200 rounded-full hover:text-gray-700 h-11 w-11 hover:bg-gray-100 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
      >
        {noLeidos > 0 && (
          <span className="absolute -right-0.5 -top-0.5 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">
            {noLeidos > 9 ? "9+" : noLeidos}
          </span>
        )}
        <svg className="fill-current" width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M10.75 2.29248C10.75 1.87827 10.4143 1.54248 10 1.54248C9.58583 1.54248 9.25004 1.87827 9.25004 2.29248V2.83613C6.08266 3.20733 3.62504 5.9004 3.62504 9.16748V14.4591H3.33337C2.91916 14.4591 2.58337 14.7949 2.58337 15.2091C2.58337 15.6234 2.91916 15.9591 3.33337 15.9591H4.37504H15.625H16.6667C17.0809 15.9591 17.4167 15.6234 17.4167 15.2091C17.4167 14.7949 17.0809 14.4591 16.6667 14.4591H16.375V9.16748C16.375 5.9004 13.9174 3.20733 10.75 2.83613V2.29248ZM14.875 14.4591V9.16748C14.875 6.47509 12.6924 4.29248 10 4.29248C7.30765 4.29248 5.12504 6.47509 5.12504 9.16748V14.4591H14.875ZM8.00004 17.7085C8.00004 18.1228 8.33583 18.4585 8.75004 18.4585H11.25C11.6643 18.4585 12 18.1228 12 17.7085C12 17.2943 11.6643 16.9585 11.25 16.9585H8.75004C8.33583 16.9585 8.00004 17.2943 8.00004 17.7085Z"
            fill="currentColor"
          />
        </svg>
      </button>

      <Dropdown
        isOpen={isOpen}
        onClose={cerrar}
        className="fixed left-3 right-3 top-16 mt-0 flex max-h-[70svh] w-auto flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:max-h-[480px] sm:w-[360px]"
      >
        <div className="flex items-center justify-between border-b border-gray-100 pb-3 dark:border-gray-700">
          <h5 className="text-lg font-semibold text-gray-800 dark:text-gray-200">Avisos</h5>
          {noLeidos > 0 && (
            <button
              onClick={leerTodo}
              className="text-xs font-medium text-brand-500 hover:text-brand-600 hover:underline"
            >
              Marcar todo como leído
            </button>
          )}
        </div>

        <ul className="custom-scrollbar mt-2 flex flex-col overflow-y-auto">
          {avisos.length === 0 && (
            <li className="px-3 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
              {cargando ? "Cargando…" : "No tienes avisos."}
            </li>
          )}

          {avisos.map((aviso) => {
            const estilo = ESTILO[aviso.kind] ?? ESTILO.SISTEMA;
            return (
              <li key={aviso.id}>
                <button
                  onClick={() => abrirAviso(aviso)}
                  className={`flex w-full gap-3 rounded-lg border-b border-gray-100 p-3 text-left transition-colors hover:bg-gray-100 dark:border-gray-800 dark:hover:bg-white/5 ${
                    aviso.leido ? "opacity-60" : ""
                  }`}
                >
                  <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${estilo.punto}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                      {aviso.title}
                    </span>
                    {aviso.body && (
                      <span className="mt-0.5 block line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                        {aviso.body}
                      </span>
                    )}
                    <span className="mt-1 flex items-center gap-2 text-[11px] text-gray-400">
                      <span className={estilo.texto}>{estilo.etiqueta}</span>
                      <span>·</span>
                      <span>{hace(aviso.createdAt)}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <Link
          href="/avisos"
          onClick={cerrar}
          className="mt-3 block min-h-11 leading-[26px] rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 text-center text-sm font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          {avisos.length > 0 ? "Ver todos los avisos" : "Ir a Avisos"}
        </Link>
      </Dropdown>
    </div>
  );
}
