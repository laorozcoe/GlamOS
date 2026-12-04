"use client"
import { useState, useMemo, useEffect } from "react";

import { BookingModal } from "@/components/calendar/BookingModal";
import { PaymentModal } from "@/components/calendar/PaymentModal";
import { SaleDetailsModal } from "@/components/calendar/SaleDetailsModal";
import DepositModal from "@/components/calendar/DepositModal";
import { MultiCheckoutModal } from "@/components/calendar/MultiCheckoutModal";
import { ExtraServiceModal } from "@/components/calendar/ExtraServiceModal";
import { useCalendarLogic } from "@/components/calendar/useCalendar";
import { Banknote, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, CheckCircle2, Clock } from 'lucide-react';
import { useBusiness } from "@/context/BusinessContext";

// --- CONFIGURACIÓN ---
const HOUR_HEIGHT = 80; // Altura de cada hora en pixeles
const TIMEZONE = 'America/Mexico_City';

const colors: string[] = [
  'bg-blue-100 border-blue-400 text-blue-800 dark:bg-blue-900/70 dark:border-blue-400 dark:text-blue-100',
  'bg-purple-100 border-purple-400 text-purple-800 dark:bg-purple-900/70 dark:border-purple-400 dark:text-purple-100',
  'bg-pink-100 border-pink-400 text-pink-800 dark:bg-pink-900/70 dark:border-pink-400 dark:text-pink-100',
  'bg-emerald-100 border-emerald-400 text-emerald-800 dark:bg-emerald-900/70 dark:border-emerald-400 dark:text-emerald-100',
  'bg-amber-100 border-amber-400 text-amber-800 dark:bg-amber-900/70 dark:border-amber-400 dark:text-amber-100',
  'bg-cyan-100 border-cyan-400 text-cyan-800 dark:bg-cyan-900/70 dark:border-cyan-400 dark:text-cyan-100',
  'bg-indigo-100 border-indigo-400 text-indigo-800 dark:bg-indigo-900/70 dark:border-indigo-400 dark:text-indigo-100',
  'bg-rose-100 border-rose-400 text-rose-800 dark:bg-rose-900/70 dark:border-rose-400 dark:text-rose-100',
  'bg-lime-100 border-lime-400 text-lime-800 dark:bg-lime-900/70 dark:border-lime-400 dark:text-lime-100',
  'bg-orange-100 border-orange-400 text-orange-800 dark:bg-orange-900/70 dark:border-orange-400 dark:text-orange-100',
];

const WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const formatReadableDate = (dateStr: string) => {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  // Determinista entre servidor (Node) y cliente (Chrome/Safari) sin diferencias de ICU
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(utcDate.getTime())) return dateStr;
  const weekday = WEEKDAYS_ES[utcDate.getUTCDay()];
  const month = MONTHS_ES[m - 1];
  return `${weekday} ${d} ${month}`;
};

const formatTime = (dateInput: any) => {
  const date = new Date(dateInput);
  return new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TIMEZONE
  }).format(date);
}

const getMexTimeParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date);
  const get = (t: string) => parseInt(parts.find(p => p.type === t)?.value ?? '0');
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
};

// --- HELPER PARA POSICIONAR ---
const getPositionStyles = (startTimeString: any, durationMinutes: any, startHour: number) => {
  const [hours, minutes] = startTimeString.split(':').map(Number);

  // 1. Calcular cuántos minutos han pasado desde el inicio del calendario
  const startInMinutes = (hours - startHour) * 60 + minutes;

  // 2. Convertir minutos a pixeles
  // (Pixeles por hora / 60 minutos) * minutos transcurridos
  const top = (startInMinutes / 60) * HOUR_HEIGHT;
  const height = (durationMinutes / 60) * HOUR_HEIGHT;

  return { top: `${top}px`, height: `${height}px` };
};

const getDurationInMinutes = (start: any, end: any) => {
  // 1. Asegurarnos de que ambas variables sean objetos Date
  const startDate = new Date(start);
  const endDate = new Date(end);

  // 2. Restar las fechas usando getTime() para mayor seguridad
  const diffInMilliseconds = endDate.getTime() - startDate.getTime();

  // 3. Convertir los milisegundos a minutos
  const diffInMinutes = diffInMilliseconds / 60000;

  // 4. Devolver un número entero
  return Math.round(diffInMinutes);
  // Nota: Usa Math.floor(diffInMinutes) si prefieres descartar los segundos 
  // incompletos en lugar de redondear hacia arriba.
}

export default function CalendarGrid() {
  const business = useBusiness();
  const logic = useCalendarLogic();

  const startHour = (business as any)?.openHour ?? 9;
  const endHour = (business as any)?.closeHour ?? 18;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  // NUEVO: Estado para controlar el empleado seleccionado en el dropdown
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>("ALL");

  // Tiempo actual solo en cliente tras montar (evita mismatch de hidratación SSR vs cliente)
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 60000); // 1 minuto
    return () => clearInterval(timer);
  }, []);

  const isToday = () => {
    const refDate = currentTime ?? new Date();
    const { year, month, day } = getMexTimeParts(refDate);
    const [y, m, d] = logic.currentDate.split('-').map(Number);
    return year === y && month === m && day === d;
  };

  // La rejilla dibuja una fila por hora, de startHour a endHour inclusive, y la
  // última cubre su propia hora completa.
  const minutosDeLaRejilla = (endHour - startHour + 1) * 60;

  const getLineTop = (): number | null => {
    if (!currentTime) return null;
    const { hour: h, minute: m } = getMexTimeParts(currentTime);
    const minutosDesdeApertura = (h - startHour) * 60 + m;

    if (minutosDesdeApertura < 0 || minutosDesdeApertura > minutosDeLaRejilla) {
      return null;
    }

    return (minutosDesdeApertura / 60) * HOUR_HEIGHT;
  };

  const lineTop = currentTime && isToday() ? getLineTop() : null;

  const userInfo = logic.getUserInfo ? logic.getUserInfo() : null;

  // NUEVO: Filtramos los empleados a mostrar basados en el select y el Rol
  const displayedEmployees = useMemo(() => {
    let filtered = logic.employees;

    // Si es Empleado regular, bloqueamos a que solo vea su información
    if (userInfo?.role === "EMPLOYEE" && userInfo.currentEmployee) {
      filtered = [userInfo.currentEmployee];
    } else if (selectedEmpFilter !== "ALL") {
      filtered = logic.employees.filter((emp: any) => emp.id === selectedEmpFilter);
    }
    return filtered;
  }, [logic.employees, selectedEmpFilter, userInfo]);

  const calculateEventPositions = (events: any[]) => {
    // 1. Agrupar por empleado
    const groupsByEmployee = events.reduce((acc: any, event: any) => {
      const empId = event.employeeId;
      if (!acc[empId]) acc[empId] = [];
      acc[empId].push({ ...event });
      return acc;
    }, {});

    const processedEvents: any[] = [];

    for (const empId in groupsByEmployee) {
      const employeeEvents = groupsByEmployee[empId];

      // 2. Ordenar por fecha de inicio
      employeeEvents.sort((a: any, b: any) => new Date(a.start).getTime() - new Date(b.start).getTime());

      // 3. Identificar TODOS los choques (pasada de reconocimiento)
      employeeEvents.forEach((event: any) => {
        const currentStart = new Date(event.start).getTime();
        const currentEnd = new Date(event.end).getTime();

        // Buscamos colisiones en todo el universo del empleado (pasado y futuro)
        event.allCollisions = employeeEvents.filter((other: any) => {
          if (event.id === other.id) return false;
          const otherStart = new Date(other.start).getTime();
          const otherEnd = new Date(other.end).getTime();
          return currentStart < otherEnd && currentEnd > otherStart;
        });
      });

      // 4. Asignar posiciones (pasada de renderizado)
      const placedEvents: any[] = [];

      employeeEvents.forEach((event: any) => {
        if (event.allCollisions.length === 0) {
          // Regla 1: Sin traslape total
          event.width = '100%';
          event.left = '0%';
        } else {
          // Regla 2 y 3: Hay colisión
          // Revisamos quién de sus colisionadores YA fue posicionado en el left 0
          const currentStart = new Date(event.start).getTime();
          const currentEnd = new Date(event.end).getTime();

          const isLeftOccupied = placedEvents.some(other => {
            // Solo nos importa si el "other" está activo AL MISMO TIEMPO que el actual
            const otherStart = new Date(other.start).getTime();
            const otherEnd = new Date(other.end).getTime();
            const overlaps = currentStart < otherEnd && currentEnd > otherStart;

            return overlaps && other.left === '0%';
          });

          event.width = '50%';
          event.left = isLeftOccupied ? '50%' : '0%';
        }

        placedEvents.push(event);
        // Limpiamos la propiedad auxiliar antes de devolver el objeto
        delete event.allCollisions;
        processedEvents.push(event);
      });
    }

    return processedEvents;
  };

  const positionedEventsByEmployee = useMemo(() => {
    const positioned = calculateEventPositions(logic.events);
    const map = new Map<string, any[]>();
    for (const ev of positioned) {
      const list = map.get(ev.employeeId) || [];
      list.push(ev);
      map.set(ev.employeeId, list);
    }
    return map;
  }, [logic.events]);

  const isViewingToday = isToday();
  const readableDate = formatReadableDate(logic.currentDate);
  const gridMinWidth = displayedEmployees.length > 1
    ? `${56 + displayedEmployees.length * 160}px`
    : undefined;

  return (
    <>
      <div className="rounded-2xl border border-gray-200 bg-white p-3 sm:p-5 dark:border-gray-800 dark:bg-white/3">
        {/* HEADER COMPACTO: Fecha + Hoy + Cobro Múltiple */}
        <div className="flex flex-col gap-3 mb-3">
          <div className="flex w-full items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => logic.handleUpdateDate(-1)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:scale-95 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              aria-label="Día anterior"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            {/* Píldora de fecha legible con selector nativo invisible encima */}
            <label className="relative flex h-10 min-w-0 flex-1 sm:flex-none sm:min-w-[210px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-bold text-gray-800 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
              <CalendarDays className="h-4 w-4 shrink-0 text-brand-500" />
              <span className="truncate">
                {isViewingToday ? `Hoy · ${readableDate}` : readableDate}
              </span>
              <input
                type="date"
                value={logic.currentDate}
                onChange={(e) => {
                  if (e.target.value) logic.setCurrentDate(e.target.value);
                }}
                aria-label="Seleccionar fecha"
                className="field-datetime absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>

            <button
              type="button"
              onClick={() => logic.handleUpdateDate(1)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 active:scale-95 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              aria-label="Día siguiente"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            {!isViewingToday && (
              <button
                type="button"
                onClick={logic.goToToday}
                className="h-10 shrink-0 rounded-xl border border-brand-200 bg-brand-50 px-3 text-xs font-bold text-brand-700 hover:bg-brand-100 active:scale-95 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-300"
              >
                Hoy
              </button>
            )}

            {/* Acciones rápidas derecha (escritorio/tablet) */}
            <div className="ml-auto flex items-center gap-2 shrink-0">
              {/* Aviso rápido de solicitudes web pendientes del día */}
              {(() => {
                const pendingWeb = (logic.events || []).filter(
                  (e: any) => e.source === "PUBLIC_WEB" && e.status === "PENDING"
                );
                if (pendingWeb.length === 0) return null;
                return (
                  <button
                    type="button"
                    onClick={() => logic.handleEventClick(pendingWeb[0])}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 text-xs font-bold text-amber-800 hover:bg-amber-100 active:scale-95 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                    title="Abrir solicitud web pendiente de confirmación"
                  >
                    <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>
                      {pendingWeb.length} por confirmar
                    </span>
                  </button>
                );
              })()}

              {(userInfo?.role !== "EMPLOYEE" || userInfo?.canCreate) && (
                <button
                  type="button"
                  onClick={logic.handleNewEventButton}
                  className="hidden sm:inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-brand-600 active:scale-95 transition-all"
                >
                  <CalendarPlus className="h-4 w-4" />
                  <span>Nueva Cita</span>
                </button>
              )}

              {/* Botón de Cobro Múltiple */}
              {userInfo?.role !== "EMPLOYEE" && (
                <button
                  type="button"
                  onClick={() => logic.setShowMultiCheckout(true)}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-100 active:scale-95 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"
                  aria-label="Cobrar varias citas"
                  title="Cobro múltiple"
                >
                  <Banknote className="h-4 w-4" />
                  <span className="hidden sm:inline">Cobro múltiple</span>
                </button>
              )}
            </div>
          </div>

          {/* PÍLDORAS DE FILTRO POR ESPECIALISTA (1 toque, scroll horizontal en móvil) */}
          {userInfo?.role !== "EMPLOYEE" && logic.employees.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedEmpFilter("ALL")}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  selectedEmpFilter === "ALL"
                    ? "bg-brand-500 text-white shadow-xs"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                Todas ({logic.events.length})
              </button>
              {logic.employees.map((employee: any) => {
                const count = (positionedEventsByEmployee.get(employee.id) || []).length;
                const active = selectedEmpFilter === String(employee.id);
                return (
                  <button
                    key={employee.id}
                    type="button"
                    onClick={() => setSelectedEmpFilter(String(employee.id))}
                    className={`shrink-0 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-brand-500 text-white shadow-xs"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                  >
                    <span>{employee.user.name}</span>
                    {count > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                          active
                            ? "bg-white/25 text-white"
                            : "bg-white text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* GRILLA UNIFICADA (scroll X + Y sincronizado, headers y horas fijos) */}
        <div className="relative h-[calc(100svh-255px)] min-h-[440px] lg:h-[calc(100svh-215px)] overflow-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 custom-scrollbar">
          {logic.loadingEvents && (
            <div className="sticky top-12 left-1/2 z-40 pointer-events-none flex justify-center -mb-7">
              <span className="rounded-full bg-gray-900/80 px-3 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur-xs dark:bg-white/90 dark:text-gray-900">
                Actualizando citas...
              </span>
            </div>
          )}

          {logic.loadingCatalogs && displayedEmployees.length === 0 ? (
            <div className="flex h-full items-center justify-center p-8 text-sm text-gray-400 animate-pulse">
              Cargando agenda del salón...
            </div>
          ) : displayedEmployees.length === 0 ? (
            <div className="flex h-full items-center justify-center p-8 text-sm text-gray-500">
              No hay especialistas activos para mostrar.
            </div>
          ) : (
            <div style={{ minWidth: gridMinWidth }} className="w-full">
              {/* CABECERA STICKY DE ESPECIALISTAS */}
              <div className="sticky top-0 z-30 flex border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900">
                <div className="sticky left-0 z-40 w-14 shrink-0 border-r border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900" />
                {displayedEmployees.map((employee: any, idx: number) => {
                  const empCount = (positionedEventsByEmployee.get(employee.id) || []).length;
                  return (
                    <div
                      key={employee.id}
                      className="flex flex-1 min-w-[160px] items-center justify-center gap-1.5 border-r border-gray-200 px-2.5 py-2.5 text-center last:border-r-0 dark:border-gray-800"
                    >
                      <span className="truncate text-xs sm:text-sm font-bold text-gray-800 dark:text-gray-100">
                        {employee.user.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-gray-200/80 px-1.5 py-0.5 text-[10px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                        {empCount}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* CUERPO DE HORAS Y EVENTOS */}
              <div className="relative">
                {/* 1. GRILLA DE FONDO */}
                {hours.map((hour) => (
                  <div
                    key={hour}
                    className="flex border-b border-gray-100 dark:border-gray-800/80"
                    style={{ height: `${HOUR_HEIGHT}px` }}
                  >
                    <div className="sticky left-0 z-20 flex w-14 shrink-0 justify-center border-r border-gray-200 bg-gray-50/95 pt-1.5 text-[11px] font-semibold text-gray-500 dark:border-gray-800 dark:bg-gray-900/95 dark:text-gray-400">
                      {hour}:00
                    </div>
                    {displayedEmployees.map((employee: any) => (
                      <div
                        key={employee.id}
                        className="relative flex-1 min-w-[160px] cursor-pointer border-r border-gray-100 transition-colors last:border-r-0 hover:bg-brand-50/40 dark:border-gray-800/80 dark:hover:bg-brand-900/15"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const y = e.clientY - rect.top;
                          const isHalfHour = y > (HOUR_HEIGHT / 2);
                          const minutes = isHalfHour ? '30' : '00';
                          const formattedHour = hour.toString().padStart(2, '0');
                          const timeString = `${formattedHour}:${minutes}`;

                          logic.handleDateClick(employee, timeString);
                        }}
                      >
                        <div className="pointer-events-none absolute top-1/2 left-0 w-full border-t border-dashed border-gray-200/80 dark:border-gray-800" />
                      </div>
                    ))}
                  </div>
                ))}

                {/* 2. CAPA DE EVENTOS */}
                <div className="pointer-events-none absolute top-0 left-14 right-0 bottom-0 flex">
                  {/* LÍNEA DE TIEMPO ACTUAL */}
                  {lineTop !== null && (
                    <div
                      className="absolute left-0 right-0 z-20 flex items-center"
                      style={{ top: `${lineTop}px` }}
                    >
                      <div className="h-2.5 w-2.5 rounded-full bg-brand-500 -ml-1.5 shadow-xs" />
                      <div className="w-full border-t-2 border-brand-500 shadow-xs" />
                    </div>
                  )}

                  {displayedEmployees.map((employee: any, index: number) => {
                    const empEvents = positionedEventsByEmployee.get(employee.id) || [];
                    const paletteClass = colors[index % colors.length];

                    return (
                      <div key={employee.id} className="relative flex-1 min-w-[160px]">
                        {empEvents.map((event: any) => {
                          const duration = getDurationInMinutes(event.start, event.end);
                          const pos = getPositionStyles(formatTime(event.start), duration, startHour);
                          const isLoading = logic.loadingEventId === event.id;
                          const isPaid = event.paymentStatus === "PAID";
                          const hasDeposit = !isPaid && event.sale?.status === "PENDING" && (event.sale?.payments?.length ?? 0) > 0;
                          const isUnconfirmedWeb = event.source === "PUBLIC_WEB" && event.status === "PENDING";

                          return (
                            <div
                              key={event.id}
                              className={`absolute overflow-hidden min-h-[44px] px-2 py-1.5 rounded-lg shadow-xs text-xs font-medium cursor-pointer hover:brightness-95 active:scale-[0.98] pointer-events-auto transition-all ${
                                isUnconfirmedWeb
                                  ? "border-2 border-dashed border-amber-500 bg-amber-50/75 text-amber-950 opacity-80 backdrop-blur-[1px] dark:border-amber-500/80 dark:bg-amber-950/40 dark:text-amber-100"
                                  : `border-l-4 dark:border ${paletteClass}`
                              } ${isLoading ? 'animate-pulse opacity-60 scale-95 duration-150' : ''}`}
                              style={{
                                top: pos.top,
                                height: pos.height,
                                width: event.width || "100%",
                                left: event.left || "0%",
                                zIndex: 10,
                              }}
                              onClick={() => logic.handleEventClick(event)}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className={`truncate font-bold leading-tight ${isUnconfirmedWeb ? "italic" : ""}`}>
                                  {userInfo?.canViewClientData !== false ? event.title : "Cita"}
                                </span>
                                {isUnconfirmedWeb && (
                                  <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                    <Clock className="h-2.5 w-2.5" />
                                    Por confirmar
                                  </span>
                                )}
                                {!isUnconfirmedWeb && isPaid && (
                                  <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    Pagada
                                  </span>
                                )}
                                {!isUnconfirmedWeb && hasDeposit && (
                                  <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                    <Clock className="h-2.5 w-2.5" />
                                    Anticipo
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] opacity-80">
                                {formatTime(event.start)} · {duration}m
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {/* MODAL DE AGENDA */}
      <BookingModal
        isOpen={logic.isOpen}
        onClose={logic.closeModal}
        isEditing={!!logic.selectedEvent}

        // Data Passing
        employees={logic.employees}
        services={logic.services}
        servicesCategories={logic.servicesCategories}
        appointments={logic.appointments}
        total={logic.total}
        anticipado={logic.anticipadoDeLaCita}
        paymentStatus={logic.selectedEvent?.paymentStatus || "UNPAID"}

        // State Passing
        date={logic.date} setDate={logic.setDate}
        time={logic.time} setTime={logic.setTime}
        customer={logic.customer} handleChangeCustomer={logic.handleChangeCustomer}
        selectedEmployee={logic.selectedEmployee} setSelectedEmployee={logic.setSelectedEmployee}
        selectedCategory={logic.selectedCategory} setSelectedCategory={logic.setSelectedCategory}
        flashCategory={logic.flashCategory}

        // Action Passing
        onAddService={logic.addServiceToCart}
        onDeleteService={logic.removeServiceFromCart}
        onSave={logic.handleSaveOrUpdate}
        guardando={logic.guardandoCita}
        onOpenPay={logic.handleShowPayModal}
        onDeleteAppointment={logic.onDeleteAppointment}
        timeEnd={logic.timeEnd} setTimeEnd={logic.setTimeEnd}

        setExtraServicesModal={logic.setExtraServicesModal}
        customers={logic.customers}
        setCustomer={logic.setCustomer}
        isAdmin={userInfo?.isAdmin || userInfo?.role === "RECEPTION"}
        canCreateAppointments={userInfo?.role !== "EMPLOYEE" || !!userInfo?.canCreate}
        canViewClientData={userInfo?.canViewClientData ?? true}
        onResolveGhost={logic.handleResolveGhost}
        appointmentStatus={logic.selectedEvent?.status}
        appointmentSource={logic.selectedEvent?.source}
        updatingStatus={logic.updatingStatus}
        onConfirmAppointment={logic.handleConfirmAppointment}
        onRejectAppointment={logic.handleRejectAppointment}
      />

      {/* MODAL DE PAGO */}
      <PaymentModal
        isOpen={logic.showPayModal}
        onClose={() => logic.setShowPayModal(false)}
        total={logic.activeTotal}
        anticipado={logic.anticipadoDeLaCita}
        onFinalize={logic.handleFinalizePayment}
        cartItems={logic.activeCartItems}
        employeeId={
          logic.selectedEmployee?.id ||
          (typeof logic.selectedEmployee === "string" ? logic.selectedEmployee : null)
        }
      />

      {/* NUEVO: MODAL DE DETALLE DE VENTA (Solo se abre si ESTÁ pagado) */}
      <SaleDetailsModal
        isOpen={logic.showSaleDetails}
        onClose={() => logic.setShowSaleDetails(false)}
        event={logic.selectedEvent}
        onReprint={logic.handleReprintTicket}
        sale={logic.saleForModal}
        canViewClientData={userInfo?.canViewClientData ?? true}
      />

      {/* Anticipo al agendar: solo aparece si el salón lo pide */}
      <DepositModal
        isOpen={!!logic.citaParaAnticipo}
        appointmentId={logic.citaParaAnticipo}
        onClose={() => logic.setCitaParaAnticipo(null)}
        onDone={logic.recargarAgenda}
        onPrint={logic.printAppointmentTicket}
        businessName={business?.name || ""}
      />

      <MultiCheckoutModal
        isOpen={logic.showMultiCheckout}
        onClose={() => logic.setShowMultiCheckout(false)}
        events={logic.events}
        onProceedToPayment={logic.handleProceedToMultiPayment}
        canViewClientData={userInfo?.canViewClientData ?? true}
      />

      {logic.extraServicesModal && (
        <ExtraServiceModal
          isOpen={logic.extraServicesModal}
          onClose={() => logic.setExtraServicesModal(false)}
          extraService={logic.extraServices}
          setExtraService={logic.setExtraServices}
          onSave={logic.addServiceToCart}
        />
      )}


    </>
  );
};