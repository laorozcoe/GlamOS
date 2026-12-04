"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import PageShell from "@/components/layout/PageShell";
import { Modal } from "@/components/ui/modal";
import {
  getWeeklyAttendance,
  saveAttendanceDay,
  type WeeklyAttendanceCell,
  type WeeklyAttendanceData,
  type WeeklyCellStatus,
  type WeeklyDayHeader,
  type WeeklyEmployeeRow,
} from "./actions";
import { aMinutos, esRetardo, minutosDeRetardo } from "@/lib/asistencia";
import {
  Check,
  Clock,
  FileText,
  Save,
  X,
  Coffee,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { toast } from "react-toastify";
import { usePayrollWeek } from "../PayrollWeekContext";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";

function addMinutesToTime(hhmm: string, mins: number): string {
  const base = aMinutos(hhmm);
  if (base === null) return "";
  const total = Math.min(23 * 60 + 59, Math.max(0, base + mins));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const STATUS_STYLE: Record<
  WeeklyCellStatus,
  {
    desktopBg: string;
    mobileBg: string;
    label: string;
  }
> = {
  PRESENT: {
    desktopBg:
      "border-emerald-200 bg-emerald-50/75 text-emerald-800 hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200",
    mobileBg:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300",
    label: "A tiempo",
  },
  LATE: {
    desktopBg:
      "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/80 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200",
    mobileBg:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-200",
    label: "Retardo",
  },
  ABSENT: {
    desktopBg:
      "border-red-300 bg-red-50 text-red-800 hover:bg-red-100/80 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200",
    mobileBg:
      "border-red-300 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/45 dark:text-red-200",
    label: "Falta",
  },
  EXCUSED: {
    desktopBg:
      "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100/80 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200",
    mobileBg:
      "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/45 dark:text-sky-200",
    label: "Justif.",
  },
  REST: {
    desktopBg:
      "border-dashed border-gray-200 bg-gray-50/70 text-gray-400 hover:bg-gray-100 dark:border-gray-800 dark:bg-gray-900/40 dark:text-gray-500",
    mobileBg:
      "border-dashed border-gray-200 bg-gray-50 text-gray-400 dark:border-gray-800 dark:bg-gray-900/40 dark:text-gray-500",
    label: "Descanso",
  },
};

export default function AttendanceClient() {
  const { refDateYmd, weekLabel } = usePayrollWeek();
  const [data, setData] = useState<WeeklyAttendanceData | null>(null);
  const [employees, setEmployees] = useState<WeeklyEmployeeRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingDay, setSavingDay] = useState<boolean>(false);

  // Modal de edición rápida de un día (guarda al instante al pulsar Guardar)
  const [editing, setEditing] = useState<{
    employeeId: string;
    employeeName: string;
    day: WeeklyDayHeader;
    cell: WeeklyAttendanceCell;
  } | null>(null);

  const loadWeek = useCallback(async (targetDate?: string) => {
    setLoading(true);
    try {
      const res = await getWeeklyAttendance(targetDate);
      setData(res);
      setEmployees(res.employees);
    } catch (err) {
      console.error(err);
      toast.error("Error cargando asistencias de la semana.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (refDateYmd) loadWeek(refDateYmd);
  }, [refDateYmd, loadWeek]);

  usePullToRefresh(() => {
    if (refDateYmd) loadWeek(refDateYmd);
  });

  const tolerance = data?.toleranceMinutes ?? 10;
  const days = data?.days ?? [];
  const todayYmd = data?.todayYmd ?? "";
  const isWeekClosed = Boolean(data?.isWeekClosed);

  // Resumen global de la semana (días hasta hoy + incidencias futuras ya registradas)
  const totals = useMemo(() => {
    let onTime = 0;
    let lates = 0;
    let absences = 0;
    let excused = 0;

    for (const emp of employees) {
      for (const cell of emp.cells) {
        const isFuture = todayYmd ? cell.ymd > todayYmd : false;
        if (cell.status === "REST") continue;
        if (isFuture && !cell.savedInDb) continue;

        if (cell.status === "PRESENT") onTime += 1;
        else if (cell.status === "LATE") lates += 1;
        else if (cell.status === "ABSENT") absences += 1;
        else if (cell.status === "EXCUSED") excused += 1;
      }
    }

    return { onTime, lates, absences, excused };
  }, [employees, todayYmd]);

  const openCellEditor = (emp: WeeklyEmployeeRow, cell: WeeklyAttendanceCell) => {
    if (isWeekClosed) return;
    const day = days.find((d) => d.ymd === cell.ymd);
    if (!day) return;
    setEditing({
      employeeId: emp.employeeId,
      employeeName: emp.employeeName,
      day,
      cell: { ...cell },
    });
  };

  const setEditingStatus = (status: WeeklyCellStatus) => {
    setEditing((prev) => {
      if (!prev) return null;
      const next = { ...prev.cell, status };
      if (status === "PRESENT") {
        next.checkInTime = prev.cell.expectedIn || prev.cell.checkInTime || "09:00";
        next.checkOutTime = prev.cell.expectedOut || prev.cell.checkOutTime || "18:00";
        next.lateMinutes = 0;
      } else if (status === "LATE") {
        const baseIn = prev.cell.expectedIn || "09:00";
        const currentIsLate = esRetardo(prev.cell.checkInTime, baseIn, tolerance);
        if (!currentIsLate) {
          next.checkInTime = addMinutesToTime(baseIn, tolerance + 5);
        }
        next.checkOutTime = prev.cell.checkOutTime || prev.cell.expectedOut || "18:00";
        next.lateMinutes = minutosDeRetardo(next.checkInTime, baseIn, tolerance);
      } else if (status === "ABSENT" || status === "EXCUSED") {
        next.lateMinutes = 0;
      } else if (status === "REST") {
        next.checkInTime = "";
        next.checkOutTime = "";
        next.notes = "";
        next.lateMinutes = 0;
      }
      return { ...prev, cell: next };
    });
  };

  const setEditingCheckIn = (newTime: string) => {
    setEditing((prev) => {
      if (!prev) return null;
      const baseIn = prev.cell.expectedIn;
      const isLateNow = baseIn ? esRetardo(newTime, baseIn, tolerance) : false;
      const lateMins = baseIn ? minutosDeRetardo(newTime, baseIn, tolerance) : 0;
      const nextStatus: WeeklyCellStatus =
        prev.cell.status === "ABSENT" || prev.cell.status === "EXCUSED"
          ? prev.cell.status
          : isLateNow
          ? "LATE"
          : "PRESENT";
      return {
        ...prev,
        cell: {
          ...prev.cell,
          checkInTime: newTime,
          status: nextStatus,
          lateMinutes: lateMins,
        },
      };
    });
  };

  const handleSaveSingleDay = async () => {
    if (!editing || savingDay) return;
    setSavingDay(true);
    try {
      const { employeeId, cell } = editing;
      await saveAttendanceDay({
        employeeId,
        ymd: cell.ymd,
        status: cell.status,
        checkInTime: cell.checkInTime,
        checkOutTime: cell.checkOutTime,
        notes: cell.notes,
      });

      // Actualización optimista inmediata en la matriz
      setEmployees((prev) =>
        prev.map((emp) => {
          if (emp.employeeId !== employeeId) return emp;
          return {
            ...emp,
            cells: emp.cells.map((c) =>
              c.ymd === cell.ymd
                ? { ...cell, savedInDb: cell.status !== "REST" }
                : c
            ),
          };
        })
      );
      toast.success("Asistencia guardada.");
      setEditing(null);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo guardar el cambio.");
    } finally {
      setSavingDay(false);
    }
  };

  return (
    <PageShell
      title={`Asistencia · ${weekLabel}`}
      description={
        isWeekClosed
          ? "Semana cerrada en Nómina (solo lectura)."
          : `Todo se asume a tiempo según horario: solo toca un día si hubo retardo, falta o permiso (tolerancia: ${tolerance} min).`
      }
    >
      {/* Aviso de semana cerrada (solo visual) */}
      {isWeekClosed && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs sm:text-sm text-gray-700 dark:border-white/10 dark:bg-white/5 dark:text-gray-300">
          <Lock className="mt-0.5 size-4 shrink-0 text-gray-500" />
          <div>
            <p className="font-semibold text-gray-900 dark:text-white">Semana cerrada · solo lectura</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Esta semana ya se cerró en el Resumen de Nómina, por lo que sus asistencias no se pueden editar. Si necesitas corregir un día, reabre primero la semana en la pestaña <strong>Resumen</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Resumen compacto de incidencias de la semana */}
      <div className="mb-4 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:gap-2">
        <div className="flex items-center justify-center sm:justify-start gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{totals.onTime}</span>
          <span className="hidden sm:inline font-medium">a tiempo</span>
        </div>
        <div className="flex items-center justify-center sm:justify-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>{totals.lates}</span>
          <span className="hidden sm:inline font-medium">retardos</span>
        </div>
        <div className="flex items-center justify-center sm:justify-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-800 dark:border-red-800/60 dark:bg-red-950/30 dark:text-red-300">
          <X className="h-3.5 w-3.5 shrink-0" />
          <span>{totals.absences}</span>
          <span className="hidden sm:inline font-medium">faltas</span>
        </div>
        <div className="flex items-center justify-center sm:justify-start gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-300">
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span>{totals.excused}</span>
          <span className="hidden sm:inline font-medium">justif.</span>
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-400 animate-pulse dark:border-gray-800 dark:bg-gray-900">
          Cargando planilla semanal...
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
          No hay empleados activos registrados.
        </div>
      ) : (
        <>
          {/* VISTA ESCRITORIO: MATRIZ SEMANAL DE TODOS LOS EMPLEADOS */}
          <div className="hidden md:block rounded-2xl border border-gray-200 bg-white overflow-x-auto dark:border-gray-800 dark:bg-gray-900">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/90 dark:border-gray-800 dark:bg-gray-900">
                  <th className="py-3 pl-4 pr-3 text-xs font-bold uppercase tracking-wide text-gray-500 min-w-[180px]">
                    Empleado
                  </th>
                  {days.map((day) => (
                    <th
                      key={day.ymd}
                      className={`px-1.5 py-3 text-center text-xs font-bold min-w-[104px] ${
                        day.isToday
                          ? "bg-brand-50/70 text-brand-700 dark:bg-brand-950/30 dark:text-brand-300"
                          : "text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      <div>{day.shortLabel} {day.dayNum}</div>
                      {day.isToday && (
                        <span className="mt-0.5 inline-block rounded-full bg-brand-500 px-1.5 py-0 text-[9px] font-bold uppercase text-white">
                          Hoy
                        </span>
                      )}
                    </th>
                  ))}
                  <th className="py-3 pl-2 pr-4 text-right text-xs font-bold uppercase tracking-wide text-gray-500 min-w-[100px]">
                    Incidencias
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {employees.map((emp) => {
                  const empLates = emp.cells.filter((c) => c.status === "LATE").length;
                  const empAbsences = emp.cells.filter((c) => c.status === "ABSENT").length;
                  const empExcused = emp.cells.filter((c) => c.status === "EXCUSED").length;

                  return (
                    <tr
                      key={emp.employeeId}
                      className="hover:bg-gray-50/60 dark:hover:bg-white/[0.02]"
                    >
                      <td className="py-3 pl-4 pr-3 align-middle">
                        <div className="font-bold text-sm text-gray-900 dark:text-white leading-tight">
                          {emp.employeeName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-gray-400">
                          {emp.inPayroll ? <span>Nómina</span> : <span>Sin nómina</span>}
                        </div>
                      </td>

                      {emp.cells.map((cell) => {
                        const dayMeta = days.find((d) => d.ymd === cell.ymd);
                        const isFuture = Boolean(dayMeta?.isFuture);
                        const style = STATUS_STYLE[cell.status];

                        return (
                          <td key={cell.ymd} className="px-1.5 py-2 align-middle">
                            <button
                              type="button"
                              disabled={isWeekClosed}
                              onClick={() => openCellEditor(emp, cell)}
                              className={`relative flex w-full flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-all ${
                                style.desktopBg
                              } ${isFuture && !cell.savedInDb ? "opacity-55" : ""} ${
                                isWeekClosed
                                  ? "cursor-default"
                                  : "active:scale-[0.97]"
                              }`}
                              title={
                                isWeekClosed
                                  ? "Semana cerrada (solo lectura)"
                                  : "Toca para marcar retardo, falta o editar horario"
                              }
                            >
                              {cell.status === "PRESENT" && (
                                <>
                                  <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                                    <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                                    {cell.checkInTime || cell.expectedIn || "OK"}
                                  </span>
                                  <span className="text-[10px] opacity-75">
                                    {cell.checkOutTime || cell.expectedOut || ""}
                                  </span>
                                </>
                              )}

                              {cell.status === "LATE" && (
                                <>
                                  <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                                    <Clock className="h-3.5 w-3.5" />
                                    {cell.lateMinutes > 0 ? `+${cell.lateMinutes}m` : "Retardo"}
                                  </span>
                                  <span className="text-[10px] font-semibold opacity-85">
                                    {cell.checkInTime}
                                  </span>
                                </>
                              )}

                              {cell.status === "ABSENT" && (
                                <>
                                  <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                                    <X className="h-3.5 w-3.5 stroke-[2.75]" />
                                    Falta
                                  </span>
                                  <span className="text-[10px] opacity-75">Sin asistir</span>
                                </>
                              )}

                              {cell.status === "EXCUSED" && (
                                <>
                                  <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                                    <FileText className="h-3.5 w-3.5" />
                                    Justif.
                                  </span>
                                  <span className="text-[10px] opacity-75">Permiso</span>
                                </>
                              )}

                              {cell.status === "REST" && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                                  <Coffee className="h-3 w-3" />
                                  Descanso
                                </span>
                              )}

                              {cell.notes && (
                                <span
                                  className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-current opacity-60"
                                  title={cell.notes}
                                />
                              )}
                            </button>
                          </td>
                        );
                      })}

                      <td className="py-3 pl-2 pr-4 text-right align-middle">
                        {empLates === 0 && empAbsences === 0 && empExcused === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                            <Check className="h-3 w-3" />
                            Perfecta
                          </span>
                        ) : (
                          <div className="flex flex-col items-end gap-1 text-[11px] font-bold">
                            {empLates > 0 && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                {empLates} {empLates === 1 ? "retardo" : "retardos"}
                              </span>
                            )}
                            {empAbsences > 0 && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                {empAbsences} {empAbsences === 1 ? "falta" : "faltas"}
                              </span>
                            )}
                            {empExcused > 0 && (
                              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                                {empExcused} justif.
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* VISTA MÓVIL: TARJETAS COMPACTAS CON TIRA DE 7 DÍAS */}
          <div className="space-y-3 md:hidden">
            {employees.map((emp) => {
              const exceptions = emp.cells.filter(
                (c) => c.status === "LATE" || c.status === "ABSENT" || c.status === "EXCUSED"
              );

              return (
                <div
                  key={emp.employeeId}
                  className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-xs dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-gray-900 dark:text-white">
                        {emp.employeeName}
                      </p>
                      <p className="text-[11px] text-gray-400">
                        {isWeekClosed
                          ? "Solo lectura (semana cerrada)"
                          : "Toca un día solo si hubo falta o retardo"}
                      </p>
                    </div>
                    {exceptions.length === 0 ? (
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                        <Check className="h-3 w-3" />
                        Sin faltas
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        {exceptions.length} {exceptions.length === 1 ? "incidencia" : "incidencias"}
                      </span>
                    )}
                  </div>

                  {/* Tira de 7 días al 100% del ancho */}
                  <div className="grid grid-cols-7 gap-1">
                    {emp.cells.map((cell, idx) => {
                      const day = days[idx];
                      if (!day) return null;
                      const style = STATUS_STYLE[cell.status];

                      return (
                        <button
                          key={cell.ymd}
                          type="button"
                          disabled={isWeekClosed}
                          onClick={() => openCellEditor(emp, cell)}
                          className={`flex flex-col items-center justify-center rounded-xl border py-2 px-0.5 transition-all ${
                            style.mobileBg
                          } ${day.isFuture && !cell.savedInDb ? "opacity-50" : ""} ${
                            day.isToday ? "ring-2 ring-brand-500/70" : ""
                          } ${isWeekClosed ? "cursor-default" : "active:scale-95"}`}
                        >
                          <span className="text-[10px] font-bold uppercase opacity-75 leading-none">
                            {day.letter}
                          </span>
                          <span className="mt-0.5 text-[11px] font-extrabold leading-none">
                            {day.dayNum}
                          </span>
                          <span className="mt-1.5 flex h-5 items-center justify-center">
                            {cell.status === "PRESENT" && (
                              <Check className="h-4 w-4 stroke-[2.75]" />
                            )}
                            {cell.status === "LATE" && (
                              <span className="text-[10px] font-extrabold leading-none">
                                {cell.lateMinutes > 0 ? `+${cell.lateMinutes}` : "Ret"}
                              </span>
                            )}
                            {cell.status === "ABSENT" && (
                              <X className="h-4 w-4 stroke-[2.75]" />
                            )}
                            {cell.status === "EXCUSED" && (
                              <span className="text-[10px] font-extrabold">J</span>
                            )}
                            {cell.status === "REST" && (
                              <span className="text-[11px] opacity-60">—</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {exceptions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-gray-100 pt-2 dark:border-gray-800">
                      {exceptions.map((ex) => {
                        const day = days.find((d) => d.ymd === ex.ymd);
                        return (
                          <button
                            key={ex.ymd}
                            type="button"
                            disabled={isWeekClosed}
                            onClick={() => openCellEditor(emp, ex)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                              ex.status === "ABSENT"
                                ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                                : ex.status === "LATE"
                                ? "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                : "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                            }`}
                          >
                            <span>{day ? `${day.shortLabel} ${day.dayNum}` : ex.ymd}:</span>
                            <span>
                              {ex.status === "ABSENT"
                                ? "Falta"
                                : ex.status === "LATE"
                                ? `Retardo ${ex.checkInTime}${ex.lateMinutes > 0 ? ` (+${ex.lateMinutes}m)` : ""}`
                                : "Justificada"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* MODAL RÁPIDO PARA MARCAR FALTA, RETARDO O EDITAR HORARIO (GUARDA AL INSTANTE) */}
      <Modal
        isOpen={Boolean(editing)}
        onClose={() => !savingDay && setEditing(null)}
        title={
          editing
            ? `${editing.employeeName} · ${editing.day.shortLabel} ${editing.day.dayNum} ${editing.day.monthShort}`
            : ""
        }
        size="md"
      >
        {editing && (
          <div className="p-5 space-y-4">
            <div className="rounded-xl bg-gray-50 px-3.5 py-2.5 text-xs text-gray-600 dark:bg-gray-800/70 dark:text-gray-300">
              {editing.cell.isScheduledWorkday ? (
                <>
                  Horario programado:{" "}
                  <strong className="text-gray-900 dark:text-white">
                    {editing.cell.expectedIn} – {editing.cell.expectedOut}
                  </strong>{" "}
                  (tolerancia {tolerance} min)
                </>
              ) : (
                <span>Este día aparece como <strong>Descanso</strong> en su horario.</span>
              )}
            </div>

            <div>
              <Label className="mb-2 block text-xs">Estado del día</Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    { k: "PRESENT" as const, label: "A tiempo", icon: <Check className="h-4 w-4" />, activeCls: "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" },
                    { k: "LATE" as const, label: "Retardo", icon: <Clock className="h-4 w-4" />, activeCls: "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200" },
                    { k: "ABSENT" as const, label: "Falta", icon: <X className="h-4 w-4" />, activeCls: "border-red-500 bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200" },
                    { k: "EXCUSED" as const, label: "Justificada", icon: <FileText className="h-4 w-4" />, activeCls: "border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200" },
                    { k: "REST" as const, label: "Descanso", icon: <Coffee className="h-4 w-4" />, activeCls: "border-gray-500 bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200" },
                  ]
                ).map((opt) => {
                  const selected = editing.cell.status === opt.k;
                  return (
                    <button
                      key={opt.k}
                      type="button"
                      onClick={() => setEditingStatus(opt.k)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2.5 text-xs font-bold transition-all ${
                        selected
                          ? opt.activeCls
                          : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      }`}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {(editing.cell.status === "PRESENT" || editing.cell.status === "LATE") && (
              <div className="space-y-3 pt-1">
                {editing.cell.expectedIn && (
                  <div>
                    <Label className="mb-1.5 block text-xs">Atajos rápidos de llegada</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "A tiempo", mins: 0 },
                        { label: "+15 min", mins: 15 },
                        { label: "+20 min", mins: 20 },
                        { label: "+30 min", mins: 30 },
                        { label: "+45 min", mins: 45 },
                        { label: "+1 hora", mins: 60 },
                      ].map((chip) => {
                        const targetTime = addMinutesToTime(editing.cell.expectedIn, chip.mins);
                        const isPicked = editing.cell.checkInTime === targetTime;
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => setEditingCheckIn(targetTime)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                              isPicked
                                ? "bg-brand-600 text-white"
                                : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200"
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="mb-1 block text-xs">Hora de entrada</Label>
                    <Input
                      type="time"
                      value={editing.cell.checkInTime || ""}
                      onChange={(e) => setEditingCheckIn(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1 block text-xs">Hora de salida</Label>
                    <Input
                      type="time"
                      value={editing.cell.checkOutTime || ""}
                      onChange={(e) =>
                        setEditing((prev) =>
                          prev ? { ...prev, cell: { ...prev.cell, checkOutTime: e.target.value } } : null
                        )
                      }
                    />
                  </div>
                </div>

                {editing.cell.status === "LATE" && editing.cell.lateMinutes > 0 && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Retardo detectado: {editing.cell.lateMinutes} minutos tarde
                  </p>
                )}
              </div>
            )}

            {editing.cell.status !== "REST" && (
              <div>
                <Label className="mb-1 block text-xs">Nota (opcional)</Label>
                <Input
                  type="text"
                  placeholder="Ej. Llegó tarde por lluvia, permiso médico..."
                  value={editing.cell.notes || ""}
                  onChange={(e) =>
                    setEditing((prev) =>
                      prev ? { ...prev, cell: { ...prev.cell, notes: e.target.value } } : null
                    )
                  }
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <Button variant="outline" disabled={savingDay} onClick={() => setEditing(null)}>
                Cancelar
              </Button>
              <Button disabled={savingDay} onClick={handleSaveSingleDay}>
                {savingDay ? "Guardando..." : <><Save className="mr-1.5 size-4" /> Guardar</>}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PageShell>
  );
}
