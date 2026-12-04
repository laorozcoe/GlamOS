import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma2";
import { sendWhatsAppCloudMessage } from "@/lib/whatsappCloud";
import { buildRetouchMessage, normalizeWhatsAppPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // En producción exigir siempre CRON_SECRET; en dev local permitir prueba
    return process.env.NODE_ENV !== "production";
  }
  const auth = req.headers.get("authorization") || "";
  return auth === `Bearer ${secret}`;
}

function toMxYmd(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function toMxTime(d: Date): string {
  return d.toLocaleTimeString("es-MX", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + days)).toISOString().slice(0, 10);
}

function diffDaysYmd(aYmd: string, bYmd: string): number {
  const [ay, am, ad] = aYmd.split("-").map(Number);
  const [by, bm, bd] = bYmd.split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

async function runWhatsAppCron() {
  const businesses = await prisma.business.findMany({
    where: {
      active: true,
      whatsappMode: { in: ["GLAMOS_MANAGED", "OWN_WABA"] },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      phone: true,
      countryCode: true,
      whatsappMode: true,
      waAutoRemind24h: true,
      waAutoRetouch: true,
      waTemplateReminderName: true,
      waTemplateRetouchName: true,
      waTemplateLang: true,
      publicBookingMode: true,
    },
  });

  const now = new Date();
  const winStart = new Date(now.getTime() + 18 * 3600000);
  const winEnd = new Date(now.getTime() + 30 * 3600000);
  const todayYmd = toMxYmd(now);
  const baseDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "";

  let remindersSent = 0;
  let retouchesSent = 0;
  let errors = 0;

  for (const biz of businesses) {
    const salonOrigin = baseDomain ? `https://${biz.slug}.${baseDomain}` : "";

    // 1. RECORDATORIOS 24H ANTES DE CITA
    if (biz.waAutoRemind24h) {
      const appts = await prisma.appointment.findMany({
        where: {
          businessId: biz.id,
          active: true,
          status: { in: ["PENDING", "CONFIRMED"] },
          waReminderSentAt: null,
          start: { gte: winStart, lte: winEnd },
        },
        include: {
          client: { select: { id: true, name: true, phone: true, whatsappOptIn: true, countryCode: true } },
          employee: { select: { user: { select: { name: true } } } },
          services: { select: { service: { select: { name: true } } } },
        },
        take: 100,
      });

      for (const appt of appts) {
        if (appt.client && appt.client.whatsappOptIn === false) continue;
        const phone = appt.client?.phone || appt.guestPhone;
        if (!phone) continue;

        const clientName = appt.client?.name || appt.guestName || "Clienta";
        const servicesText = appt.services.map((s) => s.service?.name || "Servicio").join(" + ") || "tu cita";
        const empName = appt.employee?.user?.name || "tu especialista";
        const dateLabel = toMxYmd(appt.start);
        const timeLabel = toMxTime(appt.start);

        const textBody = `¡Hola ${clientName.split(/\s+/)[0]}! ✨ Te recordamos tu cita en *${biz.name}* mañana (${dateLabel}) a las *${timeLabel}* (${servicesText} con ${empName}). Responde *CONFIRMAR* para confirmar o *REAGENDAR* si necesitas cambiarla.`;

        const res = await sendWhatsAppCloudMessage({
          businessId: biz.id,
          toPhone: phone,
          countryCode: appt.client?.countryCode || biz.countryCode,
          kind: "REMINDER_24H",
          clientId: appt.clientId,
          appointmentId: appt.id,
          textBody,
          templateName: biz.waTemplateReminderName || null,
          templateLang: biz.waTemplateLang || "es_MX",
          templateParams: [clientName.split(/\s+/)[0], biz.name, `${dateLabel} ${timeLabel}`, servicesText],
        });

        if (res.ok) {
          await prisma.appointment.update({
            where: { id: appt.id },
            data: { waReminderSentAt: new Date() },
          });
          remindersSent += 1;
        } else if (!res.skipped) {
          errors += 1;
        }
      }
    }

    // 2. RECORDATORIOS DE RETOQUE AUTOMÁTICOS (coexisten con RetouchContact sin duplicar)
    if (biz.waAutoRetouch) {
      const retouchServices = await prisma.service.findMany({
        where: { businessId: biz.id, active: true, retouchDays: { gt: 0 } },
        select: { id: true, name: true, retouchDays: true },
      });

      if (retouchServices.length > 0) {
        const svcMap = new Map(retouchServices.map((s) => [s.id, s]));
        const svcIds = retouchServices.map((s) => s.id);
        const lookback = new Date(now.getTime() - 120 * 86400000);

        const [sales, upcoming, existingContacts] = await Promise.all([
          prisma.sale.findMany({
            where: {
              businessId: biz.id,
              active: true,
              status: "COMPLETED",
              createdAt: { gte: lookback },
              items: { some: { serviceId: { in: svcIds } } },
            },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              createdAt: true,
              completedAt: true,
              clientId: true,
              employeeId: true,
              client: { select: { id: true, name: true, phone: true, countryCode: true, whatsappOptIn: true } },
              appointment: { select: { guestName: true, guestPhone: true, countryCode: true } },
              employee: { select: { user: { select: { name: true } } } },
              items: { where: { serviceId: { in: svcIds } }, select: { serviceId: true } },
            },
            take: 250,
          }),
          prisma.appointment.findMany({
            where: {
              businessId: biz.id,
              active: true,
              status: { not: "CANCELLED" },
              start: { gte: new Date(now.getTime() - 6 * 3600000) },
            },
            select: { clientId: true, guestPhone: true, client: { select: { phone: true } } },
          }),
          prisma.retouchContact.findMany({
            where: { businessId: biz.id, createdAt: { gte: lookback } },
            select: { saleId: true, serviceId: true },
          }),
        ]);

        const bookedClientIds = new Set(upcoming.map((u) => u.clientId).filter(Boolean) as string[]);
        const bookedPhones = new Set<string>();
        for (const u of upcoming) {
          const p1 = normalizeWhatsAppPhone(u.guestPhone, biz.countryCode);
          const p2 = normalizeWhatsAppPhone(u.client?.phone, biz.countryCode);
          if (p1) bookedPhones.add(p1);
          if (p2) bookedPhones.add(p2);
        }
        const contactedKeys = new Set(existingContacts.map((c) => `${c.saleId}:${c.serviceId}`));
        const seen = new Set<string>();

        for (const sale of sales) {
          if (sale.client && sale.client.whatsappOptIn === false) continue;
          const rawPhone = sale.client?.phone || sale.appointment?.guestPhone || "";
          const normPhone = normalizeWhatsAppPhone(rawPhone, biz.countryCode);
          if (!normPhone) continue;
          if ((sale.clientId && bookedClientIds.has(sale.clientId)) || bookedPhones.has(normPhone)) {
            continue;
          }

          const visitYmd = toMxYmd(sale.completedAt || sale.createdAt);
          const clientKey = sale.clientId ? `id:${sale.clientId}` : `ph:${normPhone}`;
          const clientName = sale.client?.name || sale.appointment?.guestName || "Clienta";

          for (const item of sale.items) {
            if (!item.serviceId) continue;
            const svc = svcMap.get(item.serviceId);
            if (!svc || !svc.retouchDays) continue;

            const dedup = `${clientKey}|${svc.id}`;
            if (seen.has(dedup)) continue;
            seen.add(dedup);

            if (contactedKeys.has(`${sale.id}:${svc.id}`)) continue;

            const dueYmd = addDaysYmd(visitYmd, svc.retouchDays);
            const daysUntilDue = diffDaysYmd(dueYmd, todayYmd);
            // Enviar solo cuando vence hoy o venció en los últimos 3 días
            if (daysUntilDue > 0 || daysUntilDue < -3) continue;

            const daysSince = Math.max(1, diffDaysYmd(todayYmd, visitYmd));
            const bookingUrl =
              biz.publicBookingMode !== "DISABLED" && salonOrigin
                ? `${salonOrigin}/agendar?e=${encodeURIComponent(sale.employeeId)}`
                : null;

            const textBody = buildRetouchMessage({
              clientName,
              serviceName: svc.name,
              daysSince,
              businessName: biz.name,
              employeeName: sale.employee?.user?.name || null,
              bookingUrl,
            });

            const res = await sendWhatsAppCloudMessage({
              businessId: biz.id,
              toPhone: rawPhone,
              countryCode: sale.client?.countryCode || biz.countryCode,
              kind: "RETOUCH",
              clientId: sale.clientId,
              textBody,
              templateName: biz.waTemplateRetouchName || null,
              templateLang: biz.waTemplateLang || "es_MX",
              templateParams: [clientName.split(/\s+/)[0], biz.name, svc.name, String(daysSince)],
            });

            if (res.ok) {
              await prisma.retouchContact.create({
                data: {
                  businessId: biz.id,
                  clientId: sale.clientId,
                  phone: rawPhone,
                  saleId: sale.id,
                  serviceId: svc.id,
                  serviceName: svc.name,
                  status: "SENT",
                },
              });
              retouchesSent += 1;
            } else if (!res.skipped) {
              errors += 1;
            }
          }
        }
      }
    }
  }

  return {
    processedBusinesses: businesses.length,
    remindersSent,
    retouchesSent,
    errors,
  };
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const summary = await runWhatsAppCron();
  return NextResponse.json({ ok: true, ...summary });
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const summary = await runWhatsAppCron();
  return NextResponse.json({ ok: true, ...summary });
}
