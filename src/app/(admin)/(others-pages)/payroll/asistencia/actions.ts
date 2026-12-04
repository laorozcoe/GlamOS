"use server";

import prisma from "@/lib/prisma2";
import { requireBusiness } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { esRetardo, minutosDeRetardo } from "@/lib/asistencia";
import { horarioDelDia } from "@/lib/horario";
import { aTextoFecha, deTextoFecha, rangoSemana } from "@/lib/periodo";
import { resumenAsistencia } from "@/lib/nomina";

export type WeeklyCellStatus = "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" | "REST";

export interface WeeklyDayHeader {
  ymd: string;
  jsDay: number;
  shortLabel: string;
  letter: string;
  dayNum: number;
  monthShort: string;
  isToday: boolean;
  isFuture: boolean;
}

export interface WeeklyAttendanceCell {
  ymd: string;
  jsDay: number;
  expectedIn: string;
  expectedOut: string;
  isScheduledWorkday: boolean;
  status: WeeklyCellStatus;
  checkInTime: string;
  checkOutTime: string;
  notes: string;
  savedInDb: boolean;
  lateMinutes: number;
}

export interface WeeklyEmployeeRow {
  employeeId: string;
  employeeName: string;
  role: string;
  inPayroll: boolean;
  compensationType: string;
  cells: WeeklyAttendanceCell[];
}

export interface WeeklyAttendanceData {
  weekStartYmd: string;
  weekEndYmd: string;
  todayYmd: string;
  toleranceMinutes: number;
  isWeekClosed: boolean;
  days: WeeklyDayHeader[];
  employees: WeeklyEmployeeRow[];
}

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const WEEKDAY_LETTER = ["D", "L", "M", "X", "J", "V", "S"] as const;
const MONTHS_SHORT = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
] as const;

export async function getWeeklyAttendance(refDateStr?: string): Promise<WeeklyAttendanceData> {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) throw new Error("No business found");

  const todayYmd = aTextoFecha(new Date());
  const refDate = refDateStr && /^\d{4}-\d{2}-\d{2}$/.test(refDateStr)
    ? deTextoFecha(refDateStr)
    : deTextoFecha(todayYmd);

  const negocio = await prisma.business.findUnique({
    where: { id: business.id },
    select: { lateToleranceMinutes: true, weekStartDay: true },
  });
  const tolerancia = negocio?.lateToleranceMinutes ?? 10;
  const { inicio, fin } = rangoSemana(refDate, negocio?.weekStartDay ?? 1);
  const weekStartYmd = aTextoFecha(inicio);
  const weekEndYmd = aTextoFecha(fin);

  const [sy, sm, sd] = weekStartYmd.split("-").map(Number);
  const startNoonUtc = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));

  const days: WeeklyDayHeader[] = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(startNoonUtc.getTime() + i * 86400000);
    const ymd = dt.toISOString().slice(0, 10);
    const jsDay = dt.getUTCDay();
    return {
      ymd,
      jsDay,
      shortLabel: WEEKDAY_SHORT[jsDay],
      letter: WEEKDAY_LETTER[jsDay],
      dayNum: dt.getUTCDate(),
      monthShort: MONTHS_SHORT[dt.getUTCMonth()],
      isToday: ymd === todayYmd,
      isFuture: ymd > todayYmd,
    };
  });

  const [employees, attendances, closedPeriod] = await Promise.all([
    prisma.employee.findMany({
      where: { businessId: business.id, active: true, user: { active: true } },
      include: {
        user: { select: { id: true, name: true, lastName: true } },
      },
      orderBy: [{ inPayroll: "desc" }, { user: { name: "asc" } }],
    }),
    prisma.attendance.findMany({
      where: { businessId: business.id, date: { gte: inicio, lte: fin } },
    }),
    prisma.payrollPeriod.findUnique({
      where: { businessId_periodStart: { businessId: business.id, periodStart: inicio } },
      select: { id: true },
    }),
  ]);

  const attendanceMap = new Map<string, (typeof attendances)[number]>();
  for (const att of attendances) {
    const key = `${att.employeeId}:${aTextoFecha(new Date(att.date))}`;
    attendanceMap.set(key, att);
  }

  const rows: WeeklyEmployeeRow[] = employees.map((emp) => {
    const cells: WeeklyAttendanceCell[] = days.map((day) => {
      const { entrada: expectedIn, salida: expectedOut, trabaja } = horarioDelDia(emp, day.jsDay);
      const entry = attendanceMap.get(`${emp.id}:${day.ymd}`);

      if (entry) {
        let status: WeeklyCellStatus = "PRESENT";
        if (entry.status === "ABSENT") {
          status = "ABSENT";
        } else if (entry.status === "EXCUSED") {
          status = "EXCUSED";
        } else if (
          entry.status === "LATE" ||
          esRetardo(entry.checkInTime, expectedIn, tolerancia)
        ) {
          status = "LATE";
        }

        const checkInTime = entry.checkInTime || (status === "ABSENT" ? "" : expectedIn);
        const checkOutTime = entry.checkOutTime || (status === "ABSENT" ? "" : expectedOut);
        const lateMinutes =
          status === "LATE" ? minutosDeRetardo(checkInTime, expectedIn, tolerancia) : 0;

        return {
          ymd: day.ymd,
          jsDay: day.jsDay,
          expectedIn,
          expectedOut,
          isScheduledWorkday: trabaja,
          status,
          checkInTime,
          checkOutTime,
          notes: entry.notes || "",
          savedInDb: entry.source !== "SCHEDULE",
          lateMinutes,
        };
      }

      // Sin registro en BD: pre-palomeado en su horario correcto si trabaja, o Descanso si es su día libre
      return {
        ymd: day.ymd,
        jsDay: day.jsDay,
        expectedIn,
        expectedOut,
        isScheduledWorkday: trabaja,
        status: trabaja ? "PRESENT" : "REST",
        checkInTime: trabaja ? expectedIn : "",
        checkOutTime: trabaja ? expectedOut : "",
        notes: "",
        savedInDb: false,
        lateMinutes: 0,
      };
    });

    return {
      employeeId: emp.id,
      employeeName: `${emp.user.name} ${emp.user.lastName || ""}`.trim(),
      role: emp.role,
      inPayroll: emp.inPayroll,
      compensationType: emp.compensationType,
      cells,
    };
  });

  return {
    weekStartYmd,
    weekEndYmd,
    todayYmd,
    toleranceMinutes: tolerancia,
    isWeekClosed: Boolean(closedPeriod),
    days,
    employees: rows,
  };
}

/** Guarda inmediatamente un solo día de asistencia (con bloqueo si la semana ya está cerrada en Nómina). */
export async function saveAttendanceDay(entry: {
  employeeId: string;
  ymd: string;
  status: WeeklyCellStatus;
  checkInTime: string;
  checkOutTime: string;
  notes: string;
}) {
  return saveWeeklyAttendance([entry]);
}

export async function saveWeeklyAttendance(
  entries: {
    employeeId: string;
    ymd: string;
    status: WeeklyCellStatus;
    checkInTime: string;
    checkOutTime: string;
    notes: string;
  }[]
) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) throw new Error("No business found");

  const [negocio, empleados] = await Promise.all([
    prisma.business.findUnique({
      where: { id: business.id },
      select: { lateToleranceMinutes: true, weekStartDay: true },
    }),
    prisma.employee.findMany({
      where: { businessId: business.id, active: true },
      select: {
        id: true,
        workSchedule: true,
        workScheduleStartWeekday: true,
        workScheduleEndWeekday: true,
        workScheduleStartSaturday: true,
        workScheduleEndSaturday: true,
      },
    }),
  ]);

  const tolerancia = negocio?.lateToleranceMinutes ?? 10;
  const weekStartDay = negocio?.weekStartDay ?? 1;

  // Bloquear escritura si alguna fecha pertenece a una semana ya cerrada en Nómina
  const checkedStarts = new Set<string>();
  for (const item of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.ymd)) continue;
    const { inicio } = rangoSemana(deTextoFecha(item.ymd), weekStartDay);
    const key = inicio.toISOString();
    if (checkedStarts.has(key)) continue;
    checkedStarts.add(key);

    const closed = await prisma.payrollPeriod.findUnique({
      where: { businessId_periodStart: { businessId: business.id, periodStart: inicio } },
      select: { id: true },
    });
    if (closed) {
      throw new Error("Esa semana ya está cerrada en Nómina. Reábrela en Resumen para modificar asistencias.");
    }
  }
  const empById = new Map(empleados.map((e) => [e.id, e]));

  const ops: any[] = [];
  let savedCount = 0;

  for (const item of entries) {
    const emp = empById.get(item.employeeId);
    if (!emp || !/^\d{4}-\d{2}-\d{2}$/.test(item.ymd)) continue;

    const dateObj = deTextoFecha(item.ymd);
    const [y, m, d] = item.ymd.split("-").map(Number);
    const jsDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
    const { entrada: programada, salida: programadaSalida } = horarioDelDia(emp, jsDay);

    if (item.status === "REST") {
      ops.push(
        prisma.attendance.deleteMany({
          where: {
            businessId: business.id,
            employeeId: emp.id,
            date: dateObj,
          },
        })
      );
      continue;
    }

    const cleanIn = (item.checkInTime || "").trim() || programada || null;
    const cleanOut = (item.checkOutTime || "").trim() || programadaSalida || null;
    const cleanNotes = (item.notes || "").trim().slice(0, 300) || null;

    let finalStatus: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" = "PRESENT";
    if (item.status === "ABSENT") {
      finalStatus = "ABSENT";
    } else if (item.status === "EXCUSED") {
      finalStatus = "EXCUSED";
    } else if (item.status === "LATE" || esRetardo(cleanIn, programada, tolerancia)) {
      finalStatus = "LATE";
    }

    const data = {
      status: finalStatus,
      checkInTime: finalStatus === "ABSENT" ? null : cleanIn,
      checkOutTime: finalStatus === "ABSENT" ? null : cleanOut,
      notes: cleanNotes,
      // Confirmado explícitamente desde la planilla semanal: cuenta como capturado para bonos de puntualidad
      source: "MANUAL" as const,
    };

    ops.push(
      prisma.attendance.upsert({
        where: {
          businessId_employeeId_date: {
            businessId: business.id,
            employeeId: emp.id,
            date: dateObj,
          },
        },
        update: data,
        create: {
          businessId: business.id,
          employeeId: emp.id,
          date: dateObj,
          ...data,
        },
      })
    );
    savedCount += 1;
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops);
  }

  revalidatePath("/payroll/asistencia");
  revalidatePath("/payroll");
  return { ok: true, savedCount };
}

export async function getAttendanceByDate(dateStr: string) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) throw new Error("No business found");

  const selectedDate = deTextoFecha(dateStr);
  const jsDay = selectedDate.getDay(); // 0 = domingo, 6 = sabado

  const negocio = await prisma.business.findUnique({
    where: { id: business.id },
    select: { lateToleranceMinutes: true, weekStartDay: true },
  });
  const tolerancia = negocio?.lateToleranceMinutes ?? 10;

  const employees = await prisma.employee.findMany({
    where: { businessId: business.id, active: true },
    include: {
      user: { select: { id: true, name: true, lastName: true } },
    },
  });

  const attendances = await prisma.attendance.findMany({
    where: { businessId: business.id, date: selectedDate },
  });

  // Resumen de la semana que contiene el dia consultado, con el dia de corte
  // del salon. Es lo que despues va a leer el bono de puntualidad.
  const { inicio, fin } = rangoSemana(selectedDate, negocio?.weekStartDay ?? 1);
  const resumen = await resumenAsistencia(business.id, inicio, fin);

  const records = employees.map((emp) => {
    const entry = attendances.find((a) => a.employeeId === emp.id);
    const { entrada: expectedIn, salida: expectedOut, trabaja } = horarioDelDia(emp, jsDay);
    // Dia de descanso de esta persona. No se le pide captura y no cuenta como
    // falta, pero si se puede registrar: a veces se trabaja en el dia libre.
    const descanso = !trabaja;
    const semana = resumen.get(emp.id) ?? { retardos: 0, faltas: 0, justificadas: 0, capturados: 0, esperados: 0 };

    if (entry) {
      return {
        ...entry,
        employeeName: `${emp.user.name} ${emp.user.lastName}`,
        hasRecord: true,
        expectedIn,
        expectedOut,
        isAbsent: entry.status === "ABSENT",
        isExcused: entry.status === "EXCUSED",
        descanso,
        semana,
      };
    }

    // Sin registro: se precarga el horario para que un dia normal no haya nada
    // que escribir. Queda marcado como SCHEDULE hasta que alguien lo cambie.
    return {
      id: null,
      employeeId: emp.id,
      employeeName: `${emp.user.name} ${emp.user.lastName}`,
      date: selectedDate,
      status: "PRESENT",
      checkInTime: expectedIn,
      checkOutTime: expectedOut,
      notes: "",
      source: "SCHEDULE",
      sourceRef: null,
      hasRecord: false,
      expectedIn,
      expectedOut,
      isAbsent: false,
      isExcused: false,
      descanso,
      semana,
    };
  });

  return { toleranceMinutes: tolerancia, records };
}

export async function upsertManyAttendances(records: any[], dateStr: string) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) throw new Error("No business found");

  const selectedDate = deTextoFecha(dateStr);
  const jsDay = selectedDate.getDay();

  const negocio = await prisma.business.findUnique({
    where: { id: business.id },
    select: { lateToleranceMinutes: true },
  });
  const tolerancia = negocio?.lateToleranceMinutes ?? 10;

  // El horario programado se relee de la base y no se toma del cliente: es lo
  // que decide si hubo retardo, y no puede depender de lo que llegue en el
  // formulario.
  const empleados = await prisma.employee.findMany({
    where: { businessId: business.id, active: true },
    select: {
      id: true,
      workSchedule: true,
      workScheduleStartWeekday: true, workScheduleEndWeekday: true,
      workScheduleStartSaturday: true, workScheduleEndSaturday: true,
    },
  });

  for (const record of records) {
    const { employeeId, isAbsent, isExcused, checkInTime, checkOutTime, notes } = record;

    const emp = empleados.find((e) => e.id === employeeId);
    if (!emp) continue;
    const { entrada: programada, trabaja } = horarioDelDia(emp, jsDay);

    // Dia de descanso sin nada capturado: no se guarda registro. Crear filas
    // vacias de los dias libres ensuciaria el conteo de la semana.
    if (!trabaja && !isAbsent && !isExcused && !checkInTime && !checkOutTime) continue;

    // PRESENT o LATE lo decide la hora, no quien captura.
    let finalStatus: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" = "PRESENT";
    if (isAbsent) finalStatus = "ABSENT";
    else if (isExcused) finalStatus = "EXCUSED";
    else if (esRetardo(checkInTime, programada, tolerancia)) finalStatus = "LATE";

    // Marcar falta o justificada es una decision de una persona, y escribir
    // una hora distinta a la programada tambien. Si la hora quedo igual a la
    // programada, nadie confirmo nada: sigue siendo SCHEDULE.
    const source: "SCHEDULE" | "MANUAL" =
      isAbsent || isExcused || (checkInTime || "") !== (programada || "") ? "MANUAL" : "SCHEDULE";

    const data = {
      status: finalStatus,
      checkInTime: isAbsent ? null : checkInTime,
      checkOutTime: isAbsent ? null : checkOutTime,
      notes,
      source,
    };

    await prisma.attendance.upsert({
      where: {
        businessId_employeeId_date: {
          businessId: business.id,
          employeeId,
          date: selectedDate,
        },
      },
      update: data,
      create: { businessId: business.id, employeeId, date: selectedDate, ...data },
    });
  }

  revalidatePath("/payroll/asistencia");
  return { success: true };
}
