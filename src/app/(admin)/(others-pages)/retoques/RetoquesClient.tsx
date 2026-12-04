"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import TextArea from "@/components/form/input/TextArea";
import {
  getRetoquesData,
  registrarContactoRetoque,
  deshacerContactoRetoque,
  enviarRetoquePorApi,
  type RetouchItem,
  type RetoquesPayload,
} from "./actions";
import { buildRetouchMessage, buildWhatsAppUrl } from "@/lib/whatsapp";
import {
  MessageCircle,
  RefreshCw,
  CalendarPlus,
  Search,
  X,
  Scissors,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Lock,
  Pencil,
  Send,
} from "lucide-react";
import { toast } from "react-toastify";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";

const MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function fmtShortYmd(ymd: string): string {
  const [y, m, d] = (ymd || "").split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return `${d} ${MONTHS_ES[m - 1] || m}`;
}

function urgencyBadge(item: RetouchItem): { label: string; cls: string } {
  if (item.contactStatus === "SENT") {
    return {
      label: `Avisada${item.contactedAt ? ` · ${fmtShortYmd(item.contactedAt)}` : ""}`,
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/50",
    };
  }
  if (item.contactStatus === "DISMISSED") {
    return {
      label: "Descartada",
      cls: "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700",
    };
  }
  if (item.daysUntilDue < 0) {
    const abs = Math.abs(item.daysUntilDue);
    return {
      label: `Venció hace ${abs} ${abs === 1 ? "día" : "días"}`,
      cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-800/50",
    };
  }
  if (item.daysUntilDue === 0) {
    return {
      label: "Toca hoy",
      cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50",
    };
  }
  if (item.daysUntilDue <= 7) {
    return {
      label: `En ${item.daysUntilDue} ${item.daysUntilDue === 1 ? "día" : "días"}`,
      cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50",
    };
  }
  return {
    label: `En ${item.daysUntilDue} días · ${fmtShortYmd(item.dueDate)}`,
    cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-800/50",
  };
}

export default function RetoquesClient() {
  const [data, setData] = useState<RetoquesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"pendientes" | "proximos" | "avisadas">("pendientes");
  const [employeeFilter, setEmployeeFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Modal opcional para personalizar el mensaje antes de abrir WhatsApp
  const [customTarget, setCustomTarget] = useState<RetouchItem | null>(null);
  const [customMessage, setCustomMessage] = useState("");

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getRetoquesData();
      setData(res);
    } catch (err: any) {
      toast.error(err?.message || "No se pudieron cargar los retoques.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  usePullToRefresh(cargar);

  const activeList = useMemo(() => {
    if (!data) return [];
    const base =
      tab === "pendientes"
        ? data.pendientes
        : tab === "proximos"
        ? data.proximos
        : data.avisadas;
    const q = search.trim().toLowerCase();
    return base.filter((item) => {
      if (employeeFilter !== "ALL" && item.employeeId !== employeeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.clientName.toLowerCase().includes(q) ||
        item.serviceName.toLowerCase().includes(q) ||
        item.employeeName.toLowerCase().includes(q) ||
        item.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "__")
      );
    });
  }, [data, tab, employeeFilter, search]);

  const defaultMessageFor = (item: RetouchItem) => {
    const bookingUrl =
      data?.publicBookingEnabled && typeof window !== "undefined"
        ? `${window.location.origin}/agendar?e=${encodeURIComponent(item.employeeId)}`
        : null;
    return buildRetouchMessage({
      clientName: item.clientName,
      serviceName: item.serviceName,
      daysSince: item.daysSince,
      businessName: data?.businessName || "tu salón",
      employeeName: item.employeeName,
      bookingUrl,
    });
  };

  const handleSendWhatsApp = async (item: RetouchItem, overrideMessage?: string) => {
    const msg = overrideMessage ?? defaultMessageFor(item);
    const url = buildWhatsAppUrl(item.phone, msg, item.countryCode || data?.countryCode || "MX");
    window.open(url, "_blank", "noopener,noreferrer");

    if (item.contactStatus === "SENT") {
      setCustomTarget(null);
      return;
    }

    setBusyKey(item.key);
    try {
      await registrarContactoRetoque({
        clientId: item.clientId,
        phone: item.phone,
        saleId: item.saleId,
        serviceId: item.serviceId,
        serviceName: item.serviceName,
        status: "SENT",
      });
      toast.success(`Retoque de ${item.clientName} marcado como avisado.`);
      setCustomTarget(null);
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "Se abrió WhatsApp pero no se guardó el registro.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendViaApi = async (item: RetouchItem) => {
    if (busyKey) return;
    setBusyKey(item.key);
    try {
      const msg = defaultMessageFor(item);
      const res = await enviarRetoquePorApi({
        clientId: item.clientId,
        phone: item.phone,
        countryCode: item.countryCode,
        saleId: item.saleId,
        serviceId: item.serviceId,
        serviceName: item.serviceName,
        clientName: item.clientName,
        daysSince: item.daysSince,
        message: msg,
      });
      if (!res.ok) {
        toast.error(res.error || "No se pudo enviar por API. Puedes usar wa.me como respaldo.");
        return;
      }
      toast.success(
        res.simulated
          ? `Retoque enviado a ${item.clientName} (modo simulación).`
          : `Retoque enviado automáticamente a ${item.clientName}.`
      );
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo enviar automáticamente.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDismiss = async (item: RetouchItem) => {
    setBusyKey(item.key);
    try {
      await registrarContactoRetoque({
        clientId: item.clientId,
        phone: item.phone,
        saleId: item.saleId,
        serviceId: item.serviceId,
        serviceName: item.serviceName,
        status: "DISMISSED",
      });
      toast.info(`Retoque de ${item.clientName} descartado.`);
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo descartar.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleUndo = async (item: RetouchItem) => {
    if (!item.contactId) return;
    setBusyKey(item.key);
    try {
      await deshacerContactoRetoque(item.contactId);
      toast.success("Devuelto a pendientes.");
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || "No se pudo restaurar.");
    } finally {
      setBusyKey(null);
    }
  };

  const openCustomEditor = (item: RetouchItem) => {
    setCustomTarget(item);
    setCustomMessage(defaultMessageFor(item));
  };

  return (
    <PageShell
      title="Retoques por WhatsApp"
      description="Clientas a las que ya les toca mantenimiento y aún no tienen cita agendada."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/services"
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Scissors size={15} />
            Configurar servicios
          </Link>
          <Button variant="outline" onClick={cargar} disabled={loading}>
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            <span className="ml-1.5">Actualizar</span>
          </Button>
        </div>
      }
    >
      {loading && !data ? (
        <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">
          Calculando retoques pendientes…
        </div>
      ) : data?.restricted ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50/70 p-8 text-center dark:border-gray-700 dark:bg-gray-900/50">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            <Lock size={22} />
          </div>
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            Datos de contacto restringidos
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-gray-600 dark:text-gray-400">
            Tu perfil no tiene permiso para ver teléfonos de clientas. Pide a administración activar{" "}
            <strong>Ver datos de clientes</strong> en Permisos si necesitas enviar retoques.
          </p>
        </div>
      ) : data && data.configuredServicesCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-7 sm:p-10 text-center dark:border-emerald-800/50 dark:bg-emerald-950/15">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <RefreshCw size={24} />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
            Activa tus primeros servicios con retoque
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-600 dark:text-gray-400">
            Aún no has marcado qué servicios llevan mantenimiento (por ejemplo, uñas acrílicas cada{" "}
            <strong>21 días</strong> o pestañas cada <strong>15 días</strong>). Entra a{" "}
            <strong>Servicios</strong>, elige el servicio y toca el chip de días.
          </p>
          <div className="mt-5 flex justify-center">
            <Link
              href="/services"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Scissors size={16} />
              Ir a Catálogo de Servicios
            </Link>
          </div>
        </div>
      ) : data ? (
        <div className="space-y-4">
          {/* Pestañas de estado */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-gray-100 p-1 dark:bg-gray-900">
            {[
              {
                key: "pendientes" as const,
                label: "Pendientes",
                count: data.pendientes.length,
                dot: "bg-amber-500",
              },
              {
                key: "proximos" as const,
                label: "Próximos",
                count: data.proximos.length,
                dot: "bg-sky-500",
              },
              {
                key: "avisadas" as const,
                label: "Avisadas",
                count: data.avisadas.length,
                dot: "bg-emerald-500",
              },
            ].map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                    active
                      ? "bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white"
                      : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${t.dot}`} />
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                      active
                        ? "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-100"
                        : "bg-gray-200/70 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Buscador + filtro por especialista */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar clienta, teléfono o servicio..."
                className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-500 focus:outline-none dark:border-gray-800 dark:bg-gray-900 dark:text-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
                  aria-label="Limpiar búsqueda"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {data.employees.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <button
                  type="button"
                  onClick={() => setEmployeeFilter("ALL")}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    employeeFilter === "ALL"
                      ? "bg-brand-600 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                  }`}
                >
                  Todas
                </button>
                {data.employees.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setEmployeeFilter(emp.id)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                      employeeFilter === emp.id
                        ? "bg-brand-600 text-white"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                  >
                    {emp.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Lista de tarjetas */}
          {activeList.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center dark:border-gray-800 dark:bg-gray-900/40">
              <CheckCircle2 className="mx-auto mb-2.5 h-9 w-9 text-emerald-500/80" />
              <p className="text-sm font-semibold text-gray-800 dark:text-white">
                {tab === "pendientes"
                  ? "¡Al día! No hay retoques pendientes por avisar."
                  : tab === "proximos"
                  ? "No hay retoques programados para las próximas 3 semanas."
                  : "Todavía no has marcado ningún retoque como avisado."}
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Tienes {data.configuredServicesCount}{" "}
                {data.configuredServicesCount === 1
                  ? "servicio configurado"
                  : "servicios configurados"}{" "}
                con recordatorio de retoque. Las clientas que ya tienen cita futura se ocultan automáticamente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {activeList.map((item) => {
                const badge = urgencyBadge(item);
                const isBusy = busyKey === item.key;
                return (
                  <div
                    key={item.key}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="truncate text-base font-bold text-gray-900 dark:text-white">
                            {item.clientName}
                          </h4>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {item.phone} · Atendió {item.employeeName.split(" ")[0]}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800/70 dark:text-gray-300">
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {item.serviceName}
                        </span>
                        <span>·</span>
                        <span>Última visita: {fmtShortYmd(item.lastVisitDate)}</span>
                        <span>·</span>
                        <span>Cada {item.retouchDays} días</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {data.whatsappMode !== "ASSISTED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSendViaApi(item)}
                          className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
                        >
                          <Send size={15} />
                          {item.contactStatus === "SENT" ? "Reenviar API" : "Enviar automático"}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSendWhatsApp(item)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                          data.whatsappMode !== "ASSISTED"
                            ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                            : "flex-1 min-w-[140px] bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        <MessageCircle size={16} />
                        {data.whatsappMode !== "ASSISTED"
                          ? "wa.me"
                          : item.contactStatus === "SENT"
                          ? "Reenviar WhatsApp"
                          : "Avisar por WhatsApp"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openCustomEditor(item)}
                        title="Personalizar mensaje"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      >
                        <Pencil size={15} />
                      </button>

                      <Link
                        href="/calendar"
                        title="Agendar cita"
                        className="inline-flex h-10 items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                      >
                        <CalendarPlus size={15} />
                        <span className="hidden sm:inline">Agendar</span>
                      </Link>

                      {item.contactId ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUndo(item)}
                          title="Devolver a pendientes"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
                        >
                          <RotateCcw size={15} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDismiss(item)}
                          title="Descartar este retoque"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-red-950/30"
                        >
                          <XCircle size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Modal para editar mensaje antes de enviar */}
      <Modal
        isOpen={Boolean(customTarget)}
        onClose={() => setCustomTarget(null)}
        title={`Mensaje para ${customTarget?.clientName || ""}`}
        size="md"
      >
        <div className="space-y-4 p-5">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Ajusta el texto si lo necesitas. Al pulsar <strong>Abrir WhatsApp</strong> se abrirá el chat listo para enviar y se marcará como avisada.
          </p>
          <TextArea
            rows={5}
            value={customMessage}
            onChange={(e: any) => setCustomMessage(e?.target ? e.target.value : String(e ?? ""))}
          />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setCustomTarget(null)}>
              Cancelar
            </Button>
            <button
              type="button"
              disabled={!customTarget || busyKey === customTarget.key}
              onClick={() => customTarget && handleSendWhatsApp(customTarget, customMessage)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <MessageCircle size={16} />
              Abrir WhatsApp
            </button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
