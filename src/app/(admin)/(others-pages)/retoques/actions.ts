"use server";

import prisma from "@/lib/prisma2";
import { requireSession } from "@/lib/session";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";
import { sendWhatsAppCloudMessage } from "@/lib/whatsappCloud";
import { revalidatePath } from "next/cache";

export interface RetouchItem {
  key: string;
  saleId: string;
  serviceId: string;
  serviceName: string;
  retouchDays: number;
  clientId: string | null;
  clientName: string;
  phone: string;
  countryCode: string;
  employeeId: string;
  employeeName: string;
  lastVisitDate: string; // YYYY-MM-DD (MX)
  dueDate: string; // YYYY-MM-DD (MX)
  daysSince: number;
  daysUntilDue: number;
  contactId: string | null;
  contactStatus: "SENT" | "DISMISSED" | null;
  contactedAt: string | null;
}

export interface RetoquesPayload {
  restricted: boolean;
  businessName: string;
  countryCode: string;
  publicBookingEnabled: boolean;
  whatsappMode: "ASSISTED" | "GLAMOS_MANAGED" | "OWN_WABA";
  configuredServicesCount: number;
  employees: { id: string; name: string }[];
  pendientes: RetouchItem[];
  proximos: RetouchItem[];
  avisadas: RetouchItem[];
}

function toMxYmd(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, day] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysYmd(aYmd: string, bYmd: string): number {
  const [ay, am, ad] = aYmd.split("-").map(Number);
  const [by, bm, bd] = bYmd.split("-").map(Number);
  const aUtc = Date.UTC(ay, am - 1, ad);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((aUtc - bUtc) / 86400000);
}

export async function getRetoquesData(): Promise<RetoquesPayload> {
  const session = await requireSession();
  const businessId = session.business.id;

  const [me, retouchServices, employees] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: session.employeeId },
      select: { id: true, role: true, canViewClientData: true },
    }),
    prisma.service.findMany({
      where: { businessId, active: true, retouchDays: { gt: 0 } },
      select: { id: true, name: true, retouchDays: true },
    }),
    prisma.employee.findMany({
      where: { businessId, active: true, bookable: true, user: { active: true } },
      select: { id: true, user: { select: { name: true, lastName: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const businessName = session.business.name || "Tu salón";
  const countryCode = session.business.countryCode || "MX";
  const publicBookingEnabled = session.business.publicBookingMode !== "DISABLED";
  const whatsappMode = session.business.whatsappMode || "ASSISTED";
  const employeeList = employees.map((e) => ({
    id: e.id,
    name: `${e.user.name} ${e.user.lastName || ""}`.trim(),
  }));

  if (me?.role === "EMPLOYEE" && !me.canViewClientData) {
    return {
      restricted: true,
      businessName,
      countryCode,
      publicBookingEnabled,
      whatsappMode,
      configuredServicesCount: retouchServices.length,
      employees: [],
      pendientes: [],
      proximos: [],
      avisadas: [],
    };
  }

  if (retouchServices.length === 0) {
    return {
      restricted: false,
      businessName,
      countryCode,
      publicBookingEnabled,
      whatsappMode,
      configuredServicesCount: 0,
      employees: me?.role === "EMPLOYEE" ? employeeList.filter((e) => e.id === me.id) : employeeList,
      pendientes: [],
      proximos: [],
      avisadas: [],
    };
  }

  const todayYmd = toMxYmd(new Date());
  const lookbackDate = new Date(Date.now() - 150 * 86400000);
  // Inicio del día actual en MX (UTC-6 aproximado conservador: hoy - 12h para no perder citas del día)
  const startOfTodayApprox = new Date(Date.now() - 6 * 3600000);

  const retouchServiceIds = retouchServices.map((s) => s.id);
  const serviceMap = new Map(retouchServices.map((s) => [s.id, s]));

  const [sales, upcomingAppointments, contacts] = await Promise.all([
    prisma.sale.findMany({
      where: {
        businessId,
        active: true,
        status: "COMPLETED",
        createdAt: { gte: lookbackDate },
        ...(me?.role === "EMPLOYEE" ? { employeeId: me.id } : {}),
        items: {
          some: {
            serviceId: { in: retouchServiceIds },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        completedAt: true,
        clientId: true,
        employeeId: true,
        client: { select: { id: true, name: true, phone: true, countryCode: true } },
        appointment: {
          select: { id: true, guestName: true, guestPhone: true, countryCode: true },
        },
        employee: {
          select: { id: true, user: { select: { name: true, lastName: true } } },
        },
        items: {
          where: { serviceId: { in: retouchServiceIds } },
          select: { serviceId: true, description: true },
        },
      },
    }),
    prisma.appointment.findMany({
      where: {
        businessId,
        active: true,
        status: { not: "CANCELLED" },
        start: { gte: startOfTodayApprox },
      },
      select: {
        clientId: true,
        guestPhone: true,
        client: { select: { phone: true } },
      },
    }),
    prisma.retouchContact.findMany({
      where: {
        businessId,
        createdAt: { gte: lookbackDate },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        saleId: true,
        serviceId: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);

  // Clientas que ya tienen cita futura agendada → no molestar
  const bookedClientIds = new Set<string>();
  const bookedPhones = new Set<string>();
  for (const appt of upcomingAppointments) {
    if (appt.clientId) bookedClientIds.add(appt.clientId);
    const p1 = normalizeWhatsAppPhone(appt.guestPhone, countryCode);
    const p2 = normalizeWhatsAppPhone(appt.client?.phone, countryCode);
    if (p1) bookedPhones.add(p1);
    if (p2) bookedPhones.add(p2);
  }

  // Mapa de contactos ya realizados por saleId+serviceId
  const contactMap = new Map<
    string,
    { id: string; status: "SENT" | "DISMISSED"; createdAt: Date }
  >();
  for (const c of contacts) {
    if (!c.saleId || !c.serviceId) continue;
    const k = `${c.saleId}:${c.serviceId}`;
    if (!contactMap.has(k)) {
      contactMap.set(k, {
        id: c.id,
        status: c.status as "SENT" | "DISMISSED",
        createdAt: c.createdAt,
      });
    }
  }

  // Quedarnos con la visita MÁS RECIENTE por (clienta, servicio)
  const seenClientService = new Set<string>();
  const pendientes: RetouchItem[] = [];
  const proximos: RetouchItem[] = [];
  const avisadas: RetouchItem[] = [];

  for (const sale of sales) {
    const rawPhone = sale.client?.phone || sale.appointment?.guestPhone || "";
    const cc = sale.client?.countryCode || sale.appointment?.countryCode || countryCode;
    const normalizedPhone = normalizeWhatsAppPhone(rawPhone, cc);
    if (!normalizedPhone) continue; // Sin teléfono no se puede enviar WhatsApp

    const clientId = sale.clientId || null;
    const clientName =
      sale.client?.name || sale.appointment?.guestName || "Clienta";
    const clientKey = clientId ? `id:${clientId}` : `ph:${normalizedPhone}`;

    // Si ya tiene cita futura agendada, omitimos de pendientes/próximos
    const hasFutureAppt =
      (clientId && bookedClientIds.has(clientId)) ||
      bookedPhones.has(normalizedPhone);

    const visitDate = sale.completedAt || sale.createdAt;
    const lastVisitDate = toMxYmd(visitDate);
    const employeeName = sale.employee?.user
      ? `${sale.employee.user.name} ${sale.employee.user.lastName || ""}`.trim()
      : "Equipo";

    for (const item of sale.items) {
      if (!item.serviceId) continue;
      const svc = serviceMap.get(item.serviceId);
      if (!svc || !svc.retouchDays) continue;

      const dedupKey = `${clientKey}|${svc.id}`;
      if (seenClientService.has(dedupKey)) continue;
      seenClientService.add(dedupKey);

      const dueDate = addDaysYmd(lastVisitDate, svc.retouchDays);
      const daysSince = Math.max(0, diffDaysYmd(todayYmd, lastVisitDate));
      const daysUntilDue = diffDaysYmd(dueDate, todayYmd);

      // Si venció hace más de 90 días, ya no es retoque activo (evita listas viejas)
      if (daysUntilDue < -90) continue;

      const contact = contactMap.get(`${sale.id}:${svc.id}`) || null;

      const entry: RetouchItem = {
        key: `${sale.id}:${svc.id}`,
        saleId: sale.id,
        serviceId: svc.id,
        serviceName: svc.name || item.description,
        retouchDays: svc.retouchDays,
        clientId,
        clientName,
        phone: rawPhone,
        countryCode: cc,
        employeeId: sale.employeeId,
        employeeName,
        lastVisitDate,
        dueDate,
        daysSince,
        daysUntilDue,
        contactId: contact?.id ?? null,
        contactStatus: contact?.status ?? null,
        contactedAt: contact ? toMxYmd(contact.createdAt) : null,
      };

      if (contact) {
        avisadas.push(entry);
      } else if (!hasFutureAppt) {
        if (daysUntilDue <= 7) {
          pendientes.push(entry);
        } else if (daysUntilDue <= 21) {
          proximos.push(entry);
        }
      }
    }
  }

  // Orden: pendientes más vencidos primero; próximos más cercanos primero; avisadas más recientes primero
  pendientes.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  proximos.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  avisadas.sort((a, b) => (b.contactedAt || "").localeCompare(a.contactedAt || ""));

  return {
    restricted: false,
    businessName,
    countryCode,
    publicBookingEnabled,
    whatsappMode,
    configuredServicesCount: retouchServices.length,
    employees: me?.role === "EMPLOYEE" ? employeeList.filter((e) => e.id === me.id) : employeeList,
    pendientes,
    proximos,
    avisadas,
  };
}

export async function registrarContactoRetoque(input: {
  clientId?: string | null;
  phone?: string | null;
  saleId: string;
  serviceId: string;
  serviceName: string;
  status?: "SENT" | "DISMISSED";
}) {
  const session = await requireSession();
  const me = await prisma.employee.findUnique({
    where: { id: session.employeeId },
    select: { id: true, role: true, canViewClientData: true },
  });
  if (me?.role === "EMPLOYEE" && !me.canViewClientData) {
    throw new Error("No tienes permiso para contactar clientas.");
  }

  const sale = await prisma.sale.findFirst({
    where: { id: input.saleId, businessId: session.business.id },
    select: { id: true },
  });
  if (!sale) {
    throw new Error("La venta no pertenece a este salón.");
  }

  const record = await prisma.retouchContact.create({
    data: {
      businessId: session.business.id,
      clientId: input.clientId || null,
      phone: input.phone || null,
      saleId: input.saleId,
      serviceId: input.serviceId,
      serviceName: (input.serviceName || "Servicio").slice(0, 120),
      status: input.status === "DISMISSED" ? "DISMISSED" : "SENT",
      contactedByEmployeeId: session.employeeId,
    },
    select: { id: true, status: true, createdAt: true },
  });

  revalidatePath("/retoques");
  return {
    id: record.id,
    status: record.status,
    createdAt: toMxYmd(record.createdAt),
  };
}

export async function deshacerContactoRetoque(contactId: string) {
  const session = await requireSession();
  await prisma.retouchContact.deleteMany({
    where: { id: contactId, businessId: session.business.id },
  });
  revalidatePath("/retoques");
  return { ok: true };
}

export async function enviarRetoquePorApi(input: {
  clientId?: string | null;
  phone: string;
  countryCode?: string | null;
  saleId: string;
  serviceId: string;
  serviceName: string;
  message: string;
  clientName?: string;
  daysSince?: number;
}) {
  const session = await requireSession();
  const me = await prisma.employee.findUnique({
    where: { id: session.employeeId },
    select: { id: true, role: true, canViewClientData: true },
  });
  if (me?.role === "EMPLOYEE" && !me.canViewClientData) {
    throw new Error("No tienes permiso para contactar clientas.");
  }

  const sale = await prisma.sale.findFirst({
    where: { id: input.saleId, businessId: session.business.id },
    select: { id: true },
  });
  if (!sale) {
    throw new Error("La venta no pertenece a este salón.");
  }

  const res = await sendWhatsAppCloudMessage({
    businessId: session.business.id,
    toPhone: input.phone,
    countryCode: input.countryCode || session.business.countryCode,
    kind: "RETOUCH",
    clientId: input.clientId || null,
    textBody: input.message,
    templateName: session.business.waTemplateRetouchName || null,
    templateLang: session.business.waTemplateLang || "es_MX",
    templateParams: [
      (input.clientName || "Clienta").split(/\s+/)[0],
      session.business.name,
      input.serviceName || "tu servicio",
      String(input.daysSince ?? 15),
    ],
  });

  if (!res.ok) {
    return { ok: false, error: res.error || "No se pudo enviar por WhatsApp API." };
  }

  await prisma.retouchContact.create({
    data: {
      businessId: session.business.id,
      clientId: input.clientId || null,
      phone: input.phone,
      saleId: input.saleId,
      serviceId: input.serviceId,
      serviceName: (input.serviceName || "Servicio").slice(0, 120),
      status: "SENT",
      contactedByEmployeeId: session.employeeId,
    },
  });

  revalidatePath("/retoques");
  return { ok: true, simulated: Boolean(res.simulated) };
}
