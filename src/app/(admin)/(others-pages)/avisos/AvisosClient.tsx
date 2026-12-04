"use client";

import React, { useCallback, useEffect, useState } from "react";
import PageShell from "@/components/layout/PageShell";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import TextArea from "@/components/form/input/TextArea";
import { Megaphone, BellOff } from "lucide-react";
import { toast } from "react-toastify";
import { useRouter } from "next/navigation";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import {
  getHistorialAvisos,
  puedeAvisarAlEquipo,
  avisarAlEquipo,
  marcarAvisoLeido,
  marcarTodosLeidos,
  type AvisoEnPantalla,
} from "./actions";

const ESTILO: Record<string, { barra: string; chip: string; etiqueta: string }> = {
  SOLICITUD: {
    barra: "bg-amber-500",
    chip: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
    etiqueta: "Solicitud",
  },
  ALERTA: {
    barra: "bg-red-500",
    chip: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400",
    etiqueta: "Alerta",
  },
  AVISO: {
    barra: "bg-blue-500",
    chip: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400",
    etiqueta: "Aviso",
  },
  SISTEMA: {
    barra: "bg-gray-400",
    chip: "bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-400",
    etiqueta: "Sistema",
  },
};

const LIMITE_TITULO = 120;

function fecha(iso: string): string {
  return new Date(iso).toLocaleString("es-MX", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AvisosClient() {
  const router = useRouter();
  const [avisos, setAvisos] = useState<AvisoEnPantalla[]>([]);
  const [puedeEscribir, setPuedeEscribir] = useState(false);
  const [cargando, setCargando] = useState(true);

  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [lista, permiso] = await Promise.all([
        getHistorialAvisos(),
        puedeAvisarAlEquipo(),
      ]);
      setAvisos(lista);
      setPuedeEscribir(permiso);
    } catch (e: any) {
      toast.error(e?.message || "No se pudieron cargar los avisos.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  usePullToRefresh(cargar);

  const abrirAviso = async (aviso: AvisoEnPantalla) => {
    if (!aviso.leido) {
      setAvisos((prev) =>
        prev.map((a) => (a.id === aviso.id ? { ...a, leido: true } : a))
      );
      await marcarAvisoLeido(aviso.id).catch(() => {});
    }
    if (aviso.href) router.push(aviso.href);
  };

  const leerTodo = async () => {
    setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
    await marcarTodosLeidos().catch(() => {});
  };

  const enviar = async () => {
    if (enviando) return;
    if (!titulo.trim()) {
      toast.error("El aviso necesita un título.");
      return;
    }
    setEnviando(true);
    try {
      await avisarAlEquipo(titulo, mensaje);
      toast.success("Aviso enviado a todo el equipo.");
      setAbierto(false);
      setTitulo("");
      setMensaje("");
      await cargar();
    } catch (e: any) {
      toast.error(e?.message || "No se pudo enviar el aviso.");
    } finally {
      setEnviando(false);
    }
  };

  const sinLeer = avisos.filter((a) => !a.leido).length;

  return (
    <PageShell
      title="Avisos"
      description={
        sinLeer > 0
          ? `Tienes ${sinLeer} sin leer.`
          : "Todo lo que el salón te ha querido decir."
      }
      actions={
        <div className="flex flex-wrap gap-2">
          {sinLeer > 0 && (
            <Button variant="outline" onClick={leerTodo}>
              Marcar todo como leído
            </Button>
          )}
          {puedeEscribir && (
            <Button onClick={() => setAbierto(true)} startIcon={<Megaphone size={16} />}>
              Avisar al equipo
            </Button>
          )}
        </div>
      }
    >
      {cargando ? (
        <p className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">
          Cargando…
        </p>
      ) : avisos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <BellOff className="h-10 w-10 text-gray-300 dark:text-gray-600" />
          <p className="text-sm text-gray-500 dark:text-gray-400">
            No tienes avisos todavía.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {avisos.map((aviso) => {
            const estilo = ESTILO[aviso.kind] ?? ESTILO.SISTEMA;
            return (
              <li key={aviso.id}>
                <button
                  onClick={() => abrirAviso(aviso)}
                  className={`flex w-full gap-3 rounded-xl border border-gray-100 bg-white p-4 text-left transition-colors hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:hover:bg-white/5 ${
                    aviso.leido ? "opacity-60" : ""
                  }`}
                >
                  <span className={`w-1 flex-none rounded-full ${estilo.barra}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-800 dark:text-white/90">
                        {aviso.title}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${estilo.chip}`}>
                        {estilo.etiqueta}
                      </span>
                      {!aviso.leido && (
                        <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[11px] font-medium text-white">
                          Nuevo
                        </span>
                      )}
                    </span>
                    {aviso.body && (
                      <span className="mt-1 block text-sm text-gray-600 dark:text-gray-400">
                        {aviso.body}
                      </span>
                    )}
                    <span className="mt-1 block text-xs text-gray-400">
                      {fecha(aviso.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        isOpen={abierto}
        onClose={() => setAbierto(false)}
        size="md"
        title="Avisar al equipo"
        description="Le llega a la campana de todo el personal activo del salón."
      >
        <div className="flex flex-col gap-4 px-5 py-5 sm:px-6">
          <div>
            <Label>Título</Label>
            <Input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={LIMITE_TITULO}
              placeholder="El sábado abrimos a las 9"
            />
            <p className="mt-1 text-xs text-gray-400">
              {titulo.length}/{LIMITE_TITULO}
            </p>
          </div>
          <div>
            <Label>Mensaje (opcional)</Label>
            <TextArea
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              rows={4}
              placeholder="Detalles, si hacen falta."
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button onClick={enviar} disabled={enviando}>
              {enviando ? "Enviando…" : "Enviar aviso"}
            </Button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
