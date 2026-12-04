"use server";

import prisma from "@/lib/prisma2";
import { requireBusiness, requireSession } from "@/lib/session";
import { isDemoBusiness } from "@/lib/demo";
import { isGlamosCentralConfigured, sendWhatsAppCloudMessage } from "@/lib/whatsappCloud";
import { getBusinessLogoSrc } from "@/lib/businessLogo";
import { revalidatePath, unstable_noStore as noStore } from "next/cache";

const SIMULATE = process.env.MP_SIMULATE === "true";

const SIM_DEVICES = [
  { id: "SIM_NEWLAND__N950DEMO0001", operating_mode: "PDV" },
  { id: "SIM_PAX__A910DEMO0002", operating_mode: "STANDALONE" },
];

async function getMpToken() {
  const ctx = await requireBusiness();
  if (!ctx) throw new Error("No business found");
  const biz = await prisma.business.findUnique({
    where: { id: ctx.id },
    select: { mpAccessToken: true },
  });
  return biz?.mpAccessToken ?? null;
}

// Lista las terminales registradas en la cuenta de MercadoPago del negocio.
export async function listMpDevices(customToken?: string): Promise<{ devices?: any[]; error?: string }> {
  await requireSession(["ADMIN"]);

  if (SIMULATE) return { devices: SIM_DEVICES };

  const token = customToken || (await getMpToken());
  if (!token) return { error: "No hay Access Token configurado." };

  const res = await fetch("https://api.mercadopago.com/point/integration-api/devices", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { error: data?.message || "Error al listar terminales" };
  return { devices: data?.devices ?? [] };
}

// Cambia el modo de operación de una terminal (PDV = integrada | STANDALONE = independiente).
// Requiere reiniciar la terminal para que tome efecto.
export async function changeMpDeviceMode(
  deviceId: string,
  operating_mode: "PDV" | "STANDALONE",
  customToken?: string
): Promise<{ operating_mode?: string; error?: string; isManualRequired?: boolean }> {
  const { business, role } = await requireSession(["ADMIN", "RECEPTION"]);

  if (SIMULATE) return { operating_mode };

  const cleanDeviceId = deviceId.trim();
  const terminal = await prisma.paymentTerminal.findFirst({
    where: { businessId: business.id, posId: cleanDeviceId, active: true },
    select: { mpAccessToken: true },
  });

  // Solo ADMIN puede pasar un customToken (ej. en /settings antes de guardar);
  // en cobros diarios el token se resuelve siempre desde la BD por negocio/terminal.
  const token =
    terminal?.mpAccessToken ||
    (role === "ADMIN" ? customToken : undefined) ||
    (await getMpToken());

  if (!token) return { error: "No hay Access Token de MercadoPago configurado." };

  const res = await fetch(
    `https://api.mercadopago.com/point/integration-api/devices/${encodeURIComponent(cleanDeviceId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ operating_mode }),
      signal: AbortSignal.timeout(10000),
    }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (data?.message === "Device is not allowed to perform this action" || data?.error === "113") {
        return { 
            error: "Requiere configuración manual en la terminal física.",
            isManualRequired: true 
        };
    }
    return { error: data?.message || "Error al cambiar el modo" };
  }
  return { operating_mode: data?.operating_mode ?? operating_mode };
}

// Verifica el estado real de múltiples terminales (resuelve tokens solo en servidor)
export async function checkTerminalsStatus(terminals?: any[]): Promise<Record<string, string>> {
  noStore();
  const businessCtx = await requireBusiness(["ADMIN", "RECEPTION"]);

  const dbTerminals = await prisma.paymentTerminal.findMany({
    where: { businessId: businessCtx.id, active: true },
    select: { posId: true, mpAccessToken: true },
  });

  if (SIMULATE) {
    const map: Record<string, string> = {};
    (terminals?.length ? terminals : dbTerminals).forEach((t: any) => {
      if (t?.posId) map[String(t.posId).trim()] = "PDV";
    });
    return map;
  }

  // Agrupar por access token para minimizar peticiones
  const tokensToPosIds = new Map<string, string[]>();
  const defaultToken = await getMpToken();

  dbTerminals.forEach((t) => {
    const tk = t.mpAccessToken || defaultToken;
    if (tk) {
      if (!tokensToPosIds.has(tk)) tokensToPosIds.set(tk, []);
      tokensToPosIds.get(tk)!.push(t.posId.trim());
    }
  });

  const resultMap: Record<string, string> = {};

  const promises = Array.from(tokensToPosIds.entries()).map(async ([token, posIds]) => {
    try {
      const res = await fetch("https://api.mercadopago.com/point/integration-api/devices", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const devices = data?.devices || [];
        devices.forEach((d: any) => {
          const cleanId = String(d?.id || "").trim();
          if (cleanId && posIds.includes(cleanId)) {
            resultMap[cleanId] = d.operating_mode;
          }
        });
      }
    } catch {
      // Silencioso: si MP no responde al chequeo no bloqueamos el modal
    }
  });

  await Promise.all(promises);
  return resultMap;
}

export async function getBusinessSettings() {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  const [business, employees, whatsappLogs] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessCtx.id },
      include: {
        terminals: {
          where: { active: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    prisma.employee.findMany({
      where: { businessId: businessCtx.id, active: true, user: { active: true } },
      select: {
        id: true,
        bookable: true,
        compensationType: true,
        user: { select: { name: true, lastName: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.whatsAppLog.findMany({
      where: { businessId: businessCtx.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        phone: true,
        direction: true,
        kind: true,
        mode: true,
        status: true,
        bodyPreview: true,
        errorMessage: true,
        createdAt: true,
      },
    }),
  ]);

  // themeColors requires a raw query until prisma generate runs (DLL locked by dev server)
  const raw = await prisma.$queryRaw<{ themeColors: unknown }[]>`
    SELECT "themeColors" FROM "Business" WHERE id = ${businessCtx.id}
  `;

  // Nunca devolver tokens secretos de WhatsApp ni base64 pesado al navegador
  const {
    waAccessToken: rawWaToken,
    waWebhookVerifyToken: rawWaVerify,
    logoUrl: rawLogoUrl,
    ...safeBusiness
  } = (business || {}) as any;

  const slug = safeBusiness.slug || "demo-glamos";

  return {
    ...safeBusiness,
    hasCustomLogo: Boolean(rawLogoUrl),
    logoPreviewSrc: getBusinessLogoSrc({ slug, logoUrl: rawLogoUrl }, "sidebar"),
    logoFallbackSrc: getBusinessLogoSrc({ slug, logoUrl: null }, "sidebar"),
    hasWaAccessToken: Boolean(rawWaToken),
    hasWaWebhookVerifyToken: Boolean(rawWaVerify),
    glamosWaReady: isGlamosCentralConfigured(),
    whatsappLogs: whatsappLogs.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
    })),
    themeColors: raw[0]?.themeColors ?? null,
    employees: employees.map((e) => ({
      id: e.id,
      name: `${e.user.name} ${e.user.lastName}`.trim(),
      bookable: e.bookable,
      compensationType: e.compensationType,
    })),
  };
}

export async function saveWhatsAppSettings(input: {
  whatsappMode: "ASSISTED" | "GLAMOS_MANAGED" | "OWN_WABA";
  waPhoneNumberId?: string;
  waBusinessAccountId?: string;
  waAccessToken?: string;
  waWebhookVerifyToken?: string;
  waAutoRemind24h?: boolean;
  waAutoRetouch?: boolean;
  waTemplateReminderName?: string;
  waTemplateRetouchName?: string;
  waTemplateLang?: string;
}) {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  const validModes = ["ASSISTED", "GLAMOS_MANAGED", "OWN_WABA"] as const;
  const mode = validModes.includes(input.whatsappMode)
    ? input.whatsappMode
    : "ASSISTED";

  const cleanToken = typeof input.waAccessToken === "string" ? input.waAccessToken.trim() : "";
  const cleanVerify =
    typeof input.waWebhookVerifyToken === "string" ? input.waWebhookVerifyToken.trim() : "";

  await prisma.business.update({
    where: { id: businessCtx.id },
    data: {
      whatsappMode: mode,
      waPhoneNumberId: (input.waPhoneNumberId || "").trim() || null,
      waBusinessAccountId: (input.waBusinessAccountId || "").trim() || null,
      ...(cleanToken ? { waAccessToken: cleanToken } : {}),
      ...(cleanVerify ? { waWebhookVerifyToken: cleanVerify } : {}),
      waAutoRemind24h: input.waAutoRemind24h !== false,
      waAutoRetouch: input.waAutoRetouch !== false,
      waTemplateReminderName:
        (input.waTemplateReminderName || "").trim().slice(0, 100) ||
        "glamos_recordatorio_cita",
      waTemplateRetouchName:
        (input.waTemplateRetouchName || "").trim().slice(0, 100) ||
        "glamos_recordatorio_retoque",
      waTemplateLang: (input.waTemplateLang || "").trim().slice(0, 12) || "es_MX",
    },
  });

  revalidatePath("/settings");
  revalidatePath("/retoques");
  return { ok: true };
}

export async function sendTestWhatsAppAction(testPhone: string) {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  const digits = String(testPhone || "").replace(/\D/g, "");
  if (digits.length < 10) {
    return { ok: false, error: "Escribe un número de WhatsApp válido (10 dígitos)." };
  }

  const res = await sendWhatsAppCloudMessage({
    businessId: businessCtx.id,
    toPhone: digits,
    countryCode: businessCtx.countryCode,
    kind: "TEST",
    textBody: `¡Hola! Esta es una prueba de WhatsApp automático desde *${businessCtx.name}* en GlamOS ✨`,
  });

  const logs = await prisma.whatsAppLog.findMany({
    where: { businessId: businessCtx.id },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: {
      id: true,
      phone: true,
      direction: true,
      kind: true,
      mode: true,
      status: true,
      bodyPreview: true,
      errorMessage: true,
      createdAt: true,
    },
  });

  return {
    ...res,
    logs: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
  };
}

export async function updateThemeColors(themeColors: Record<string, string>) {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  await prisma.$executeRawUnsafe(
    `UPDATE "Business" SET "themeColors" = $1::jsonb WHERE id = $2`,
    JSON.stringify(themeColors),
    businessCtx.id
  );

  revalidatePath("/settings");
}

export async function updateBusinessSettings(data: any) {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  const {
    name, phone, email, address, mpAccessToken, mpStoreId, mpWebhookSecret, mpAccounts,
    openHour, closeHour, weekStartDay, lateToleranceMinutes, askDepositOnBooking, productRevenuePool,
    publicBookingMode, publicBookingDepositType, publicBookingDepositValue, publicBookingNote,
    loyaltyEnabled, loyaltyStampsGoal, loyaltyRewardTitle, loyaltyRewardType, loyaltyRewardValue,
  } = data;

  const validPool = productRevenuePool === "SELLER" ? "SELLER" : "SHARED_POOL";
  const validBookingModes = ["DISABLED", "REQUEST_ONLY", "DEPOSIT_REQUIRED", "FLEXIBLE"] as const;
  const bookingMode = validBookingModes.includes(publicBookingMode)
    ? (publicBookingMode as (typeof validBookingModes)[number])
    : undefined;
  const depositType = publicBookingDepositType === "PERCENT" ? "PERCENT" : "FIXED";
  const rawDepositVal = Number(publicBookingDepositValue);
  const depositVal = Number.isFinite(rawDepositVal) && rawDepositVal > 0
    ? (depositType === "PERCENT" ? Math.min(100, rawDepositVal) : rawDepositVal)
    : 100;
  const cleanNote =
    typeof publicBookingNote === "string"
      ? publicBookingNote.trim().slice(0, 400) || null
      : undefined;

  const validRewardTypes = ["PERCENTAGE", "FIXED", "COURTESY"] as const;
  const rewardType = validRewardTypes.includes(loyaltyRewardType)
    ? loyaltyRewardType
    : undefined;
  const rawGoal = Number(loyaltyStampsGoal);
  const stampsGoal = Number.isFinite(rawGoal) ? Math.min(20, Math.max(2, Math.round(rawGoal))) : undefined;
  const rawRewardVal = Number(loyaltyRewardValue);
  const rewardVal = Number.isFinite(rawRewardVal) && rawRewardVal > 0
    ? (rewardType === "PERCENTAGE" ? Math.min(100, rawRewardVal) : rawRewardVal)
    : undefined;
  const cleanRewardTitle =
    typeof loyaltyRewardTitle === "string"
      ? loyaltyRewardTitle.trim().slice(0, 140) || "15% de descuento en tu siguiente visita"
      : undefined;

  const updated = await prisma.business.update({
    where: { id: businessCtx.id },
    data: {
      name,
      phone,
      email,
      address,
      mpAccessToken,
      mpStoreId,
      mpWebhookSecret,
      mpAccounts,
      openHour: Number(openHour),
      closeHour: Number(closeHour),
      weekStartDay: Number(weekStartDay),
      // Acotada entre 0 y 120: una tolerancia negativa marcaria retardo a
      // quien llega temprano, y dos horas ya no es tolerancia.
      lateToleranceMinutes: Math.min(120, Math.max(0, Number(lateToleranceMinutes) || 0)),
      askDepositOnBooking: !!askDepositOnBooking,
      productRevenuePool: validPool,
      ...(bookingMode ? { publicBookingMode: bookingMode } : {}),
      ...(publicBookingDepositType !== undefined ? { publicBookingDepositType: depositType } : {}),
      ...(publicBookingDepositValue !== undefined ? { publicBookingDepositValue: depositVal } : {}),
      ...(cleanNote !== undefined ? { publicBookingNote: cleanNote } : {}),
      ...(loyaltyEnabled !== undefined ? { loyaltyEnabled: Boolean(loyaltyEnabled) } : {}),
      ...(stampsGoal !== undefined ? { loyaltyStampsGoal: stampsGoal } : {}),
      ...(cleanRewardTitle !== undefined ? { loyaltyRewardTitle: cleanRewardTitle } : {}),
      ...(rewardType !== undefined ? { loyaltyRewardType: rewardType } : {}),
      ...(rewardVal !== undefined ? { loyaltyRewardValue: rewardVal } : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      phone: true,
      email: true,
      address: true,
      openHour: true,
      closeHour: true,
      weekStartDay: true,
      lateToleranceMinutes: true,
      askDepositOnBooking: true,
      productRevenuePool: true,
      publicBookingMode: true,
      publicBookingDepositType: true,
      publicBookingDepositValue: true,
      publicBookingNote: true,
      loyaltyEnabled: true,
      loyaltyStampsGoal: true,
      loyaltyRewardTitle: true,
      loyaltyRewardType: true,
      loyaltyRewardValue: true,
    },
  });

  revalidatePath("/settings");
  revalidatePath("/agendar");
  return updated;
}

export async function getActiveTerminals() {
  noStore();
  const businessCtx = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!businessCtx) throw new Error("No business found");

  // Nunca exponer mpAccessToken al cliente: el servidor lo resuelve por terminalId/posId.
  return prisma.paymentTerminal.findMany({
    where: { businessId: businessCtx.id, active: true },
    select: {
      id: true,
      businessId: true,
      name: true,
      posId: true,
      employeeId: true,
      isDefault: true,
      active: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function savePaymentTerminals(terminals: any[]) {
  const businessCtx = await requireBusiness(["ADMIN"]);
  if (!businessCtx) throw new Error("No business found");

  // Validar que cualquier employeeId asignado pertenezca a este salón
  const validEmployeeIds = new Set(
    (
      await prisma.employee.findMany({
        where: { businessId: businessCtx.id, active: true },
        select: { id: true },
      })
    ).map((e) => e.id)
  );

  // Soft delete all active terminals not in the payload
  const incomingIds = terminals.map((t) => t.id).filter(Boolean);
  
  await prisma.paymentTerminal.updateMany({
    where: {
      businessId: businessCtx.id,
      id: { notIn: incomingIds }
    },
    data: { active: false }
  });

  // Upsert the remaining (siempre acotado por businessId para impedir IDOR entre salones)
  for (const t of terminals) {
    const cleanPosId = String(t.posId || "").trim();
    const assignedEmployeeId =
      t.employeeId && validEmployeeIds.has(String(t.employeeId))
        ? String(t.employeeId)
        : null;

    if (t.id) {
       const { count } = await prisma.paymentTerminal.updateMany({
         where: { id: t.id, businessId: businessCtx.id },
         data: {
           name: t.name,
           posId: cleanPosId,
           mpAccessToken: t.mpAccessToken || null,
           employeeId: assignedEmployeeId,
           isDefault: !!t.isDefault
         }
       });
       if (count === 0) {
         throw new Error("Terminal no pertenece a este negocio.");
       }
    } else {
       await prisma.paymentTerminal.create({
         data: {
           businessId: businessCtx.id,
           name: t.name,
           posId: cleanPosId,
           mpAccessToken: t.mpAccessToken || null,
           employeeId: assignedEmployeeId,
           isDefault: !!t.isDefault
         }
       });
    }
  }

  revalidatePath("/settings");
  return { success: true };
}

export async function simulateDemoData() {
    // Solo ADMIN: borra TODAS las ventas, citas y cortes de caja del salon.
    const business = await requireBusiness(["ADMIN"]);
    if (!isDemoBusiness(business)) {
        return { error: 'Solo disponible en el sitio demo.' };
    }
    
    // 1. Delete all appointments, sales, cash closes for this business
    await prisma.saleItem.deleteMany({ where: { sale: { businessId: business.id } } });
    await prisma.payment.deleteMany({ where: { businessId: business.id } });
    await prisma.sale.deleteMany({ where: { businessId: business.id } });
    await prisma.appointment.deleteMany({ where: { businessId: business.id } });
    await prisma.cashClose.deleteMany({ where: { businessId: business.id } });
    
    // 2. Fetch employees and services
    const employees = await prisma.employee.findMany({ where: { businessId: business.id } });
    if (employees.length === 0) return { error: 'No hay empleadas' };
    
    let services = await prisma.service.findMany({ where: { businessId: business.id } });
    if (services.length === 0) {
        // Service.categoryId es obligatorio. Antes se creaban sin categoría y el
        // createMany fallaba, así que la simulación se caía justo después de
        // haber borrado las ventas.
        const categoria =
            (await prisma.serviceCategory.findFirst({ where: { businessId: business.id } })) ??
            (await prisma.serviceCategory.create({
                data: { businessId: business.id, name: 'General', order: 1 },
            }));

        await prisma.service.createMany({
            data: [
                { name: 'Corte de Cabello', price: 200, duration: 30, businessId: business.id, categoryId: categoria.id },
                { name: 'Manicura', price: 300, duration: 45, businessId: business.id, categoryId: categoria.id },
                { name: 'Tinte', price: 800, duration: 120, businessId: business.id, categoryId: categoria.id },
                { name: 'Pedicura', price: 350, duration: 45, businessId: business.id, categoryId: categoria.id }
            ]
        });
        services = await prisma.service.findMany({ where: { businessId: business.id } });
    }
    
    // 3. Datos de los ultimos 14 dias y los 2 siguientes.
    //
    // Se arma TODO en memoria y se inserta en cinco `createMany`, en vez de
    // un create por cita y otro por venta dentro del bucle. Antes eran del
    // orden de 300 viajes a la base uno detras de otro: en local se notaba
    // lento, y en una funcion de Vercel -que tiene limite de tiempo- no
    // alcanzaba a terminar y se cortaba a la mitad.
    const now = new Date();
    const startDate = new Date();
    startDate.setDate(now.getDate() - 14);
    const hasta = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);

    const clientNames = ['Laura G.', 'Carmen S.', 'Andrea M.', 'Lucia T.', 'Valeria R.'];
    const paymentMethods = ['CASH', 'CARD', 'TRANSFER'];

    const citas: any[] = [];
    const serviciosDeCita: any[] = [];
    const ventas: any[] = [];
    const partidas: any[] = [];
    const pagos: any[] = [];

    for (let d = new Date(startDate); d <= hasta; d.setDate(d.getDate() + 1)) {
        const numApps = Math.floor(Math.random() * 4) + 2;

        for (let i = 0; i < numApps; i++) {
            const emp = employees[Math.floor(Math.random() * employees.length)];
            const serv = services[Math.floor(Math.random() * services.length)];
            const guestName = clientNames[Math.floor(Math.random() * clientNames.length)];
            const hour = Math.floor(Math.random() * 8) + 10; // de 10 a 17

            const start = new Date(d);
            start.setHours(hour, 0, 0, 0);
            const end = new Date(start.getTime() + serv.duration * 60000);
            const isPast = start < now;

            // Los ids se generan aqui para poder enlazar cita, servicio, venta
            // y pago sin tener que esperar a que la base devuelva cada uno.
            const citaId = crypto.randomUUID();

            citas.push({
                id: citaId,
                businessId: business.id,
                employeeId: emp.id,
                title: serv.name,
                start,
                end,
                guestName,
                guestPhone: '5550000000',
                status: isPast ? 'COMPLETED' : 'PENDING',
                totalAmount: serv.price,
            });

            // El ticket de una cita son sus AppointmentService, no el `title`.
            // Sin esta fila la cita se ve con nombre en la agenda pero vacia
            // al abrirla, en $0, y no se puede cobrar.
            serviciosDeCita.push({
                id: crypto.randomUUID(),
                appointmentId: citaId,
                serviceId: serv.id,
                price: serv.price,
            });

            if (isPast) {
                const ventaId = crypto.randomUUID();
                const method = paymentMethods[Math.floor(Math.random() * paymentMethods.length)];

                ventas.push({
                    id: ventaId,
                    businessId: business.id,
                    employeeId: emp.id,
                    appointmentId: citaId,
                    subtotal: serv.price,
                    total: serv.price,
                    status: 'COMPLETED',
                    createdAt: start,
                    updatedAt: start,
                });
                partidas.push({
                    id: crypto.randomUUID(),
                    saleId: ventaId,
                    description: serv.name,
                    quantity: 1,
                    price: serv.price,
                    serviceId: serv.id,
                });
                pagos.push({
                    id: crypto.randomUUID(),
                    saleId: ventaId,
                    businessId: business.id,
                    method: method as any,
                    amount: serv.price,
                    status: 'COMPLETED',
                });
            }
        }
    }

    // El orden respeta las llaves foraneas: primero las citas, luego lo que
    // cuelga de ellas.
    await prisma.appointment.createMany({ data: citas });
    await prisma.appointmentService.createMany({ data: serviciosDeCita });
    await prisma.sale.createMany({ data: ventas });
    await prisma.saleItem.createMany({ data: partidas });
    await prisma.payment.createMany({ data: pagos });

    return { ok: true };
}
