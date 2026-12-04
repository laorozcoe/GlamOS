import "server-only";

import prisma from "@/lib/prisma2";
import { horarioDelDia, normalizarHorario } from "@/lib/horario";
import { avisarAAdmins, crearAvisos } from "@/lib/avisos";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";
import { getBusinessLogoSrc } from "@/lib/businessLogo";
import { awardLoyaltyStampForSale, generateClientPublicToken } from "@/lib/loyalty";

const SIMULATE = process.env.MP_SIMULATE === "true";

export function mxTodayYmd(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

export function mxNowMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return h * 60 + m;
}

/** Convierte YYYY-MM-DD + HH:MM en hora de Ciudad de México (UTC-6) a Date UTC real. */
export function mxLocalToDate(ymd: string, hhmm: string): Date {
  return new Date(`${ymd}T${hhmm}:00-06:00`);
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToHhmm(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function computeDepositAmount(
  total: number,
  depositType: string,
  depositValue: number
): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const val = Number(depositValue) || 0;
  if (val <= 0) return Math.min(total, 100);
  if (depositType === "PERCENT") {
    const pct = Math.min(100, Math.max(1, val));
    return Math.max(1, Math.min(total, Math.round((total * pct) / 100)));
  }
  return Math.max(1, Math.min(total, Math.round(val)));
}

export interface PublicBookingConfig {
  business: {
    id: string;
    name: string;
    slug: string;
    logoSrc: string | null;
    phone: string | null;
    address: string | null;
    countryCode: string;
    openHour: number;
    closeHour: number;
    themeColors: Record<string, string> | null;
    publicBookingMode: "DISABLED" | "REQUEST_ONLY" | "DEPOSIT_REQUIRED" | "FLEXIBLE";
    publicBookingDepositType: "FIXED" | "PERCENT";
    publicBookingDepositValue: number;
    publicBookingNote: string | null;
    hasMpCheckout: boolean;
  };
  categories: {
    id: string;
    name: string;
    services: {
      id: string;
      name: string;
      description: string | null;
      price: number;
      duration: number;
    }[];
  }[];
  employees: {
    id: string;
    name: string;
    initials: string;
    bio: string | null;
  }[];
}

export async function getPublicBookingConfig(businessId: string): Promise<PublicBookingConfig | null> {
  const [business, categories, employees, terminalCount] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId, active: true },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        phone: true,
        address: true,
        countryCode: true,
        openHour: true,
        closeHour: true,
        themeColors: true,
        mpAccessToken: true,
        publicBookingMode: true,
        publicBookingDepositType: true,
        publicBookingDepositValue: true,
        publicBookingNote: true,
      },
    }),
    prisma.serviceCategory.findMany({
      where: { businessId, active: true },
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        services: {
          where: { active: true },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            duration: true,
          },
        },
      },
    }),
    prisma.employee.findMany({
      where: { businessId, active: true, bookable: true, user: { active: true } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        bio: true,
        user: { select: { name: true, lastName: true } },
      },
    }),
    prisma.paymentTerminal.count({
      where: { businessId, active: true, mpAccessToken: { not: null } },
    }),
  ]);

  if (!business) return null;

  const hasMpCheckout = SIMULATE || Boolean(business.mpAccessToken) || terminalCount > 0;

  return {
    business: {
      id: business.id,
      name: business.name,
      slug: business.slug,
      logoSrc: business.logoUrl ? getBusinessLogoSrc(business, "sidebar") : null,
      phone: business.phone,
      address: business.address,
      countryCode: business.countryCode || "MX",
      openHour: business.openHour ?? 9,
      closeHour: business.closeHour ?? 18,
      themeColors:
        business.themeColors && typeof business.themeColors === "object" && !Array.isArray(business.themeColors)
          ? (business.themeColors as Record<string, string>)
          : null,
      publicBookingMode: business.publicBookingMode,
      publicBookingDepositType: business.publicBookingDepositType === "PERCENT" ? "PERCENT" : "FIXED",
      publicBookingDepositValue: Number(business.publicBookingDepositValue ?? 100),
      publicBookingNote: business.publicBookingNote,
      hasMpCheckout,
    },
    categories: categories.filter((c) => c.services.length > 0),
    employees: employees.map((e) => {
      const fullName = `${e.user.name} ${e.user.lastName || ""}`.trim();
      const parts = fullName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : (fullName.slice(0, 2) || "SP").toUpperCase();
      return {
        id: e.id,
        name: fullName,
        initials,
        bio: e.bio,
      };
    }),
  };
}

export interface AvailableSlot {
  time: string;
  availableEmployeeIds: string[];
}

export async function getAvailableSlots(
  businessId: string,
  dateYmd: string,
  durationMin: number,
  requestedEmployeeId?: string | null
): Promise<{ date: string; durationMin: number; slots: AvailableSlot[] }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
    throw new Error("Fecha inválida.");
  }

  const todayYmd = mxTodayYmd();
  if (dateYmd < todayYmd) {
    return { date: dateYmd, durationMin, slots: [] };
  }

  const safeDuration = Math.max(15, Math.min(480, Math.round(Number(durationMin) || 30)));
  const dayStart = mxLocalToDate(dateYmd, "00:00");
  const dayEnd = mxLocalToDate(dateYmd, "23:59");
  const [y, m, d] = dateYmd.split("-").map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();

  const [business, employees, appointments] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId },
      select: { openHour: true, closeHour: true },
    }),
    prisma.employee.findMany({
      where: {
        businessId,
        active: true,
        bookable: true,
        user: { active: true },
        ...(requestedEmployeeId && requestedEmployeeId !== "ANY"
          ? { id: requestedEmployeeId }
          : {}),
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        workSchedule: true,
        workScheduleStartWeekday: true,
        workScheduleEndWeekday: true,
        workScheduleStartSaturday: true,
        workScheduleEndSaturday: true,
      },
    }),
    prisma.appointment.findMany({
      where: {
        businessId,
        active: true,
        status: { not: "CANCELLED" },
        start: { lt: dayEnd },
        end: { gt: dayStart },
      },
      select: {
        employeeId: true,
        start: true,
        end: true,
        paymentStatus: true,
        holdExpiresAt: true,
      },
    }),
  ]);

  if (!business || employees.length === 0) {
    return { date: dateYmd, durationMin: safeDuration, slots: [] };
  }

  const now = new Date();
  const activeAppts = appointments.filter((a) => {
    // Liberar holds expirados sin pago
    if (a.holdExpiresAt && a.holdExpiresAt < now && a.paymentStatus === "UNPAID") {
      return false;
    }
    return true;
  });

  const bizOpenMin = (business.openHour ?? 9) * 60;
  const bizCloseMin = (business.closeHour ?? 18) * 60;
  const minAllowedToday = dateYmd === todayYmd ? mxNowMinutes() + 30 : 0;

  // Mapa de hora -> lista de employeeIds disponibles
  const slotMap = new Map<string, string[]>();

  for (const emp of employees) {
    const fullSchedule = normalizarHorario(emp.workSchedule, emp);
    const hasCustomSchedule = fullSchedule.some((day) => day.trabaja);

    let startMin = bizOpenMin;
    let endMin = bizCloseMin;

    if (hasCustomSchedule) {
      const todaySchedule = horarioDelDia(emp, dayOfWeek);
      if (!todaySchedule.trabaja) continue; // Día de descanso de esta especialista
      startMin = hhmmToMinutes(todaySchedule.entrada);
      endMin = hhmmToMinutes(todaySchedule.salida);
    }

    if (endMin - startMin < safeDuration) continue;

    const empAppts = activeAppts.filter((a) => a.employeeId === emp.id);

    for (let cursor = startMin; cursor + safeDuration <= endMin; cursor += 30) {
      if (dateYmd === todayYmd && cursor < minAllowedToday) continue;

      const hhmm = minutesToHhmm(cursor);
      const slotStart = mxLocalToDate(dateYmd, hhmm);
      const slotEnd = new Date(slotStart.getTime() + safeDuration * 60000);

      const overlaps = empAppts.some((a) => a.start < slotEnd && a.end > slotStart);
      if (!overlaps) {
        const list = slotMap.get(hhmm) || [];
        list.push(emp.id);
        slotMap.set(hhmm, list);
      }
    }
  }

  const slots: AvailableSlot[] = Array.from(slotMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, availableEmployeeIds]) => ({ time, availableEmployeeIds }));

  return { date: dateYmd, durationMin: safeDuration, slots };
}

export async function createPublicBooking(params: {
  businessId: string;
  origin: string;
  serviceIds: string[];
  employeeId?: string | null;
  date: string;
  time: string;
  clientName: string;
  clientPhone: string;
  notes?: string | null;
  choice?: "REQUEST" | "DEPOSIT";
}) {
  const business = await prisma.business.findUnique({
    where: { id: params.businessId, active: true },
    select: {
      id: true,
      name: true,
      slug: true,
      phone: true,
      countryCode: true,
      mpAccessToken: true,
      publicBookingMode: true,
      publicBookingDepositType: true,
      publicBookingDepositValue: true,
    },
  });

  if (!business) throw new Error("Salón no encontrado.");
  if (business.publicBookingMode === "DISABLED") {
    throw new Error("Las reservas en línea están pausadas temporalmente.");
  }

  const cleanName = String(params.clientName || "").trim().slice(0, 80);
  const rawPhone = String(params.clientPhone || "").trim();
  const phoneDigits = rawPhone.replace(/\D/g, "");
  if (cleanName.length < 2) throw new Error("Ingresa tu nombre completo.");
  if (phoneDigits.length < 8 || phoneDigits.length > 15) {
    throw new Error("Ingresa un número de WhatsApp válido (10 dígitos).");
  }

  const uniqueServiceIds = Array.from(new Set(params.serviceIds || [])).filter(Boolean);
  if (uniqueServiceIds.length === 0) {
    throw new Error("Selecciona al menos un servicio.");
  }

  const services = await prisma.service.findMany({
    where: { id: { in: uniqueServiceIds }, businessId: business.id, active: true },
    select: { id: true, name: true, price: true, duration: true },
  });
  if (services.length !== uniqueServiceIds.length) {
    throw new Error("Uno o más servicios ya no están disponibles.");
  }

  const totalDuration = services.reduce((acc, s) => acc + Math.max(15, Number(s.duration) || 30), 0);
  const totalAmount = services.reduce((acc, s) => acc + Number(s.price || 0), 0);
  const serviceNames = services.map((s) => s.name).join(" + ");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date) || !/^\d{2}:\d{2}$/.test(params.time)) {
    throw new Error("Fecha u hora inválida.");
  }

  // Revalidar disponibilidad real para evitar doble reserva
  const avail = await getAvailableSlots(
    business.id,
    params.date,
    totalDuration,
    params.employeeId || "ANY"
  );
  const matchingSlot = avail.slots.find((s) => s.time === params.time);
  if (!matchingSlot || matchingSlot.availableEmployeeIds.length === 0) {
    throw new Error("Ese horario acaba de ocuparse. Por favor elige otra hora disponible.");
  }

  const assignedEmployeeId =
    params.employeeId && matchingSlot.availableEmployeeIds.includes(params.employeeId)
      ? params.employeeId
      : matchingSlot.availableEmployeeIds[0];

  const assignedEmployee = await prisma.employee.findFirst({
    where: { id: assignedEmployeeId, businessId: business.id, active: true },
    select: {
      id: true,
      user: { select: { name: true, lastName: true } },
      terminals: {
        where: { active: true, mpAccessToken: { not: null } },
        select: { mpAccessToken: true },
        take: 1,
      },
    },
  });
  if (!assignedEmployee) throw new Error("Especialista no disponible.");

  const empName = `${assignedEmployee.user.name} ${assignedEmployee.user.lastName || ""}`.trim();

  // Resolver elección final según el modo del salón
  let finalMode: "REQUEST" | "DEPOSIT" = "REQUEST";
  if (business.publicBookingMode === "DEPOSIT_REQUIRED") {
    finalMode = "DEPOSIT";
  } else if (business.publicBookingMode === "FLEXIBLE") {
    finalMode = params.choice === "DEPOSIT" ? "DEPOSIT" : "REQUEST";
  } else {
    finalMode = "REQUEST";
  }

  const depositAmount =
    finalMode === "DEPOSIT"
      ? computeDepositAmount(
          totalAmount,
          business.publicBookingDepositType,
          business.publicBookingDepositValue
        )
      : 0;

  // Buscar o crear cliente por teléfono (normalizado en dígitos de 10 si MX)
  const storedPhone = phoneDigits.length === 12 && phoneDigits.startsWith("52")
    ? phoneDigits.slice(2)
    : phoneDigits;

  let client = await prisma.client.findFirst({
    where: {
      businessId: business.id,
      OR: [
        { phone: storedPhone },
        { phone: rawPhone },
        { phone: normalizeWhatsAppPhone(rawPhone, business.countryCode) },
      ],
    },
    select: { id: true, name: true },
  });

  if (!client) {
    client = await prisma.client.create({
      data: {
        businessId: business.id,
        name: cleanName,
        phone: storedPhone,
        countryCode: business.countryCode || "MX",
        employeeId: assignedEmployee.id,
        publicToken: generateClientPublicToken(),
      },
      select: { id: true, name: true },
    });
  }

  const start = mxLocalToDate(params.date, params.time);
  const end = new Date(start.getTime() + totalDuration * 60000);
  const cleanNotes = String(params.notes || "").trim().slice(0, 300) || null;

  // Resolver token MP ANTES de crear el hold si es modo DEPOSIT
  const mpToken = assignedEmployee.terminals[0]?.mpAccessToken || business.mpAccessToken || null;
  if (finalMode === "DEPOSIT" && !SIMULATE && !mpToken) {
    throw new Error(
      "El pago de anticipo en línea aún no está activado en este salón. Elige solicitar cita o contacta al salón."
    );
  }

  const holdExpiresAt =
    finalMode === "DEPOSIT" ? new Date(Date.now() + 15 * 60 * 1000) : null;

  const appointment = await prisma.appointment.create({
    data: {
      businessId: business.id,
      clientId: client.id,
      employeeId: assignedEmployee.id,
      title: `${cleanName} · ${serviceNames}`.slice(0, 120),
      start,
      end,
      status: "PENDING",
      paymentStatus: "UNPAID",
      totalAmount,
      guestName: cleanName,
      guestPhone: storedPhone,
      countryCode: business.countryCode || "MX",
      notes: cleanNotes ? `[Web] ${cleanNotes}` : "[Agenda web]",
      source: "PUBLIC_WEB",
      holdExpiresAt,
      depositAmount,
      services: {
        create: services.map((s) => ({
          service: { connect: { id: s.id } },
          price: s.price,
        })),
      },
    },
    select: { id: true },
  });

  if (finalMode === "REQUEST") {
    const avisoBody = `${serviceNames} · ${params.date} a las ${params.time} con ${empName} (${storedPhone})`;
    const bookingHref = `/calendar?cita=${encodeURIComponent(appointment.id)}&fecha=${encodeURIComponent(params.date)}`;
    await avisarAAdmins(business.id, {
      kind: "SOLICITUD",
      title: `Solicitud web · ${cleanName}`,
      body: avisoBody,
      href: bookingHref,
      sourceType: "PUBLIC_BOOKING",
      sourceId: appointment.id,
    }).catch(() => {});

    // También avisar a la especialista asignada si no fuera admin
    await crearAvisos(business.id, [assignedEmployee.id], {
      kind: "SOLICITUD",
      title: `Solicitud web · ${cleanName}`,
      body: avisoBody,
      href: bookingHref,
      sourceType: "PUBLIC_BOOKING_EMP",
      sourceId: appointment.id,
    }).catch(() => {});

    return {
      mode: "REQUEST" as const,
      appointmentId: appointment.id,
      summary: {
        businessName: business.name,
        businessPhone: business.phone,
        clientName: cleanName,
        employeeName: empName,
        services: serviceNames,
        date: params.date,
        time: params.time,
        totalAmount,
        depositAmount: 0,
      },
    };
  }

  // Modo DEPOSIT → crear Checkout Pro en Mercado Pago (o simulado)
  const returnBase = `${params.origin.replace(/\/$/, "")}/agendar`;
  if (SIMULATE) {
    const simUrl = `${returnBase}?pago=aprobado&cita=${encodeURIComponent(appointment.id)}&sim=1`;
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: { mpPreferenceId: `SIM_PREF_${appointment.id.slice(0, 8)}` },
    });
    return {
      mode: "DEPOSIT" as const,
      appointmentId: appointment.id,
      checkoutUrl: simUrl,
      depositAmount,
      expiresAt: holdExpiresAt?.toISOString() || null,
    };
  }

  const prefPayload = {
    items: [
      {
        title: `Anticipo · ${serviceNames}`.slice(0, 200),
        quantity: 1,
        currency_id: "MXN",
        unit_price: depositAmount,
      },
    ],
    payer: {
      name: cleanName,
    },
    external_reference: `glamos_booking:${appointment.id}`,
    notification_url: `${params.origin.replace(/\/$/, "")}/api/mp/webhook?businessId=${encodeURIComponent(
      business.id
    )}`,
    back_urls: {
      success: `${returnBase}?pago=aprobado&cita=${encodeURIComponent(appointment.id)}`,
      pending: `${returnBase}?pago=pendiente&cita=${encodeURIComponent(appointment.id)}`,
      failure: `${returnBase}?pago=fallido&cita=${encodeURIComponent(appointment.id)}`,
    },
    auto_return: "approved",
    expires: true,
    expiration_date_to: holdExpiresAt!.toISOString(),
  };

  const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${mpToken}`,
    },
    body: JSON.stringify(prefPayload),
    signal: AbortSignal.timeout(10000),
  });

  const prefData = await mpRes.json().catch(() => null);
  if (!mpRes.ok || !prefData?.init_point) {
    // Cancelar el hold si MP rechazó crear la preferencia
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: { status: "CANCELLED", active: false, holdExpiresAt: null },
    });
    throw new Error(
      prefData?.message || "No se pudo generar el enlace de pago con Mercado Pago. Intenta de nuevo."
    );
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { mpPreferenceId: String(prefData.id || "") },
  });

  return {
    mode: "DEPOSIT" as const,
    appointmentId: appointment.id,
    checkoutUrl: String(prefData.init_point),
    depositAmount,
    expiresAt: holdExpiresAt?.toISOString() || null,
  };
}

/**
 * Confirma de forma idempotente una cita pública cuyo anticipo en Mercado Pago fue aprobado.
 * Se invoca desde /api/mp/webhook (y desde retorno simulado cuando MP_SIMULATE=true).
 */
export async function confirmPublicBookingPayment(params: {
  businessId: string;
  appointmentId: string;
  mpPaymentId: string;
  paidAmount: number;
  mpFee?: number | null;
  mpNetReceived?: number | null;
  mpTaxes?: number | null;
  mpReleaseDate?: Date | null;
}) {
  const appt = await prisma.appointment.findFirst({
    where: { id: params.appointmentId, businessId: params.businessId, active: true },
    include: {
      services: { include: { service: { select: { id: true, name: true } } } },
      sale: { select: { id: true } },
      employee: { select: { id: true, user: { select: { name: true, lastName: true } } } },
    },
  });

  if (!appt) return null;
  if (appt.sale?.id) {
    // Ya fue procesado por un webhook previo: idempotente
    return appt.sale.id;
  }

  const paid = Math.max(0, Number(params.paidAmount) || Number(appt.depositAmount) || 0);
  const fullyPaid = paid >= Number(appt.totalAmount || 0) - 0.01;
  const now = new Date();

  const sale = await prisma.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: "CONFIRMED",
        paymentStatus: fullyPaid ? "PAID" : "PARTIALLY_PAID",
        holdExpiresAt: null,
        depositAmount: paid,
      },
    });

    const createdSale = await tx.sale.create({
      data: {
        businessId: params.businessId,
        clientId: appt.clientId,
        employeeId: appt.employeeId,
        appointmentId: appt.id,
        subtotal: appt.totalAmount,
        discount: 0,
        total: appt.totalAmount,
        status: fullyPaid ? "COMPLETED" : "PENDING",
        completedAt: fullyPaid ? now : null,
        notes: fullyPaid ? "Pagado en línea (Agenda web)" : `Anticipo en línea ($${paid})`,
        mpPaymentId: params.mpPaymentId,
        mpFee: params.mpFee ?? null,
        mpNetReceived: params.mpNetReceived ?? null,
        mpTaxes: params.mpTaxes ?? null,
        mpReleaseDate: params.mpReleaseDate ?? null,
        items: {
          create: appt.services.map((s) => ({
            serviceId: s.serviceId,
            description: s.service?.name || "Servicio",
            quantity: 1,
            price: s.price,
          })),
        },
        payments: {
          create: {
            businessId: params.businessId,
            amount: paid,
            amountReceived: paid,
            changeReturned: 0,
            method: "CARD",
            status: "COMPLETED",
            isDeposit: !fullyPaid,
          },
        },
      },
      select: { id: true },
    });

    return createdSale;
  });

  const serviceNames = appt.services.map((s) => s.service?.name || "Servicio").join(" + ");
  const dateStr = appt.start.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const timeStr = appt.start.toLocaleTimeString("en-GB", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  await avisarAAdmins(params.businessId, {
    kind: "AVISO",
    title: `Cita apartada en línea · ${appt.guestName || "Clienta"}`,
    body: `Anticipo $${paid} aprobado · ${serviceNames} · ${dateStr} ${timeStr}`,
    href: `/calendar?cita=${encodeURIComponent(appt.id)}&fecha=${encodeURIComponent(dateStr)}`,
    sourceType: "PUBLIC_BOOKING_PAID",
    sourceId: appt.id,
  }).catch(() => {});

  if (fullyPaid) {
    await awardLoyaltyStampForSale({
      businessId: params.businessId,
      clientId: appt.clientId,
      appointmentId: appt.id,
    });
  }

  return sale.id;
}
