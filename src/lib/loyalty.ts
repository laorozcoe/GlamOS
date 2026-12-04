import "server-only";

import crypto from "node:crypto";
import prisma from "@/lib/prisma2";
import { getBusinessLogoSrc } from "@/lib/businessLogo";
import { avisarAAdmins } from "@/lib/avisos";

export function generateClientPublicToken(): string {
  return crypto.randomBytes(12).toString("hex");
}

function generateRewardCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PREMIO-${suffix}`;
}

export async function ensureClientPublicToken(clientId: string): Promise<string | null> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, publicToken: true },
  });
  if (!client) return null;
  if (client.publicToken) return client.publicToken;

  const token = generateClientPublicToken();
  await prisma.client.update({
    where: { id: client.id },
    data: { publicToken: token },
  });
  return token;
}

/**
 * Suma 1 sello a la tarjeta de lealtad de la clienta al completar una venta.
 * Si alcanza la meta (ej. 5 sellos), reinicia el contador y emite un cupón real
 * canjeable en caja que aparece de inmediato en su perfil /c/<token>.
 */
export async function awardLoyaltyStampForSale(params: {
  businessId: string;
  clientId?: string | null;
  appointmentId?: string | null;
}) {
  try {
    const business = await prisma.business.findUnique({
      where: { id: params.businessId },
      select: {
        id: true,
        loyaltyEnabled: true,
        loyaltyStampsGoal: true,
        loyaltyRewardTitle: true,
        loyaltyRewardType: true,
        loyaltyRewardValue: true,
      },
    });
    if (!business || !business.loyaltyEnabled) return null;

    let resolvedClientId = params.clientId || null;
    if (!resolvedClientId && params.appointmentId) {
      const appt = await prisma.appointment.findFirst({
        where: { id: params.appointmentId, businessId: params.businessId },
        select: { clientId: true, guestPhone: true },
      });
      resolvedClientId = appt?.clientId || null;
      if (!resolvedClientId && appt?.guestPhone) {
        const digits = appt.guestPhone.replace(/\D/g, "");
        if (digits.length >= 8) {
          const found = await prisma.client.findFirst({
            where: {
              businessId: params.businessId,
              active: true,
              OR: [{ phone: appt.guestPhone }, { phone: digits }, { phone: digits.slice(-10) }],
            },
            select: { id: true },
          });
          resolvedClientId = found?.id || null;
        }
      }
    }

    if (!resolvedClientId) return null;

    const client = await prisma.client.findFirst({
      where: { id: resolvedClientId, businessId: params.businessId, active: true },
      select: { id: true, name: true, publicToken: true },
    });
    if (!client) return null;

    if (!client.publicToken) {
      await ensureClientPublicToken(client.id).catch(() => {});
    }

    const goal = Math.max(2, Math.min(20, Number(business.loyaltyStampsGoal) || 5));

    const current = await prisma.loyaltyPoint.upsert({
      where: {
        businessId_clientId: { businessId: params.businessId, clientId: client.id },
      },
      create: {
        businessId: params.businessId,
        clientId: client.id,
        points: 1,
        totalStamps: 1,
        rewardsEarned: 0,
      },
      update: {
        points: { increment: 1 },
        totalStamps: { increment: 1 },
      },
    });

    let unlockedCouponCode: string | null = null;
    let finalPoints = current.points;

    if (current.points >= goal) {
      finalPoints = current.points - goal;
      await prisma.loyaltyPoint.update({
        where: { id: current.id },
        data: {
          points: finalPoints,
          rewardsEarned: { increment: 1 },
        },
      });

      const rewardType = business.loyaltyRewardType || "PERCENTAGE";
      const isCourtesy = rewardType === "COURTESY";
      const couponType = rewardType === "FIXED" ? "FIXED" : "PERCENTAGE";
      const couponValue = isCourtesy
        ? 100
        : Math.max(1, Number(business.loyaltyRewardValue) || 15);

      const now = new Date();
      const endDate = new Date(now.getTime() + 90 * 86400000);

      // Intentar generar código único hasta 3 veces
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidate = generateRewardCode();
        try {
          await prisma.coupon.create({
            data: {
              businessId: params.businessId,
              clientId: client.id,
              code: candidate,
              name: business.loyaltyRewardTitle || "Premio de lealtad",
              category: isCourtesy ? "COURTESY" : "DISCOUNT",
              type: couponType,
              value: couponValue,
              minPurchase: 0,
              serviceNote: isCourtesy ? business.loyaltyRewardTitle : null,
              limitType: "BOTH",
              totalStock: 1,
              usedCount: 0,
              startDate: now,
              endDate,
              active: true,
              couponKind: "GENERIC",
            },
          });
          unlockedCouponCode = candidate;
          break;
        } catch {
          // Colisión de código: reintentar
        }
      }

      if (unlockedCouponCode) {
        await avisarAAdmins(params.businessId, {
          kind: "AVISO",
          title: `¡${client.name} completó su tarjeta de sellos!`,
          body: `Se generó el cupón ${unlockedCouponCode} (${business.loyaltyRewardTitle}).`,
          href: "/coupons",
          sourceType: "LOYALTY_REWARD",
          sourceId: `${client.id}:${current.totalStamps}`,
        }).catch(() => {});
      }
    }

    return {
      awarded: true,
      points: finalPoints,
      goal,
      totalStamps: current.totalStamps,
      unlockedCouponCode,
    };
  } catch (err) {
    console.error("[loyalty] Error sumando sello:", err);
    return null;
  }
}

export interface ClientLoyaltyProfile {
  business: {
    name: string;
    slug: string;
    logoSrc: string | null;
    phone: string | null;
    address: string | null;
    countryCode: string;
    themeColors: Record<string, string> | null;
    publicBookingEnabled: boolean;
    loyaltyEnabled: boolean;
    loyaltyStampsGoal: number;
    loyaltyRewardTitle: string;
  };
  client: {
    id: string;
    name: string;
    phone: string | null;
    publicToken: string;
    favoriteEmployeeId: string | null;
  };
  stamps: {
    current: number;
    goal: number;
    total: number;
    rewardsEarned: number;
  };
  coupons: {
    id: string;
    code: string;
    name: string;
    category: string;
    type: string;
    value: number;
    used: boolean;
    expired: boolean;
    endDate: string; // YYYY-MM-DD
  }[];
  upcomingAppointments: {
    id: string;
    date: string;
    time: string;
    status: string;
    paymentStatus: string;
    employeeName: string;
    services: string;
    totalAmount: number;
  }[];
  recentVisits: {
    id: string;
    date: string;
    employeeName: string;
    services: string;
    total: number;
  }[];
}

function toMxYmd(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function toMxTime(d: Date): string {
  return d.toLocaleTimeString("en-GB", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export async function getClientLoyaltyProfile(
  businessId: string,
  token: string
): Promise<ClientLoyaltyProfile | null> {
  const cleanToken = String(token || "").trim();
  if (!cleanToken || cleanToken.length < 10) return null;

  const client = await prisma.client.findFirst({
    where: {
      businessId,
      publicToken: cleanToken,
      active: true,
    },
    select: {
      id: true,
      name: true,
      phone: true,
      publicToken: true,
      employeeId: true,
    },
  });

  if (!client || !client.publicToken) return null;

  const now = new Date();

  const [business, loyaltyRow, coupons, upcoming, sales] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId, active: true },
      select: {
        name: true,
        slug: true,
        logoUrl: true,
        phone: true,
        address: true,
        countryCode: true,
        themeColors: true,
        publicBookingMode: true,
        loyaltyEnabled: true,
        loyaltyStampsGoal: true,
        loyaltyRewardTitle: true,
      },
    }),
    prisma.loyaltyPoint.findUnique({
      where: { businessId_clientId: { businessId, clientId: client.id } },
      select: { points: true, totalStamps: true, rewardsEarned: true },
    }),
    prisma.coupon.findMany({
      where: { businessId, clientId: client.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        type: true,
        value: true,
        usedCount: true,
        totalStock: true,
        endDate: true,
      },
    }),
    prisma.appointment.findMany({
      where: {
        businessId,
        clientId: client.id,
        active: true,
        status: { not: "CANCELLED" },
        start: { gte: new Date(now.getTime() - 2 * 3600000) },
      },
      orderBy: { start: "asc" },
      take: 5,
      select: {
        id: true,
        start: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        employee: { select: { user: { select: { name: true, lastName: true } } } },
        services: { select: { service: { select: { name: true } } } },
      },
    }),
    prisma.sale.findMany({
      where: {
        businessId,
        clientId: client.id,
        active: true,
        status: "COMPLETED",
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        createdAt: true,
        completedAt: true,
        total: true,
        employeeId: true,
        employee: { select: { user: { select: { name: true, lastName: true } } } },
        items: { select: { description: true } },
      },
    }),
  ]);

  if (!business) return null;

  const goal = Math.max(2, Math.min(20, Number(business.loyaltyStampsGoal) || 5));
  const favoriteEmployeeId = client.employeeId || sales[0]?.employeeId || null;

  return {
    business: {
      name: business.name,
      slug: business.slug,
      logoSrc: business.logoUrl ? getBusinessLogoSrc(business, "sidebar") : null,
      phone: business.phone,
      address: business.address,
      countryCode: business.countryCode || "MX",
      themeColors:
        business.themeColors && typeof business.themeColors === "object" && !Array.isArray(business.themeColors)
          ? (business.themeColors as Record<string, string>)
          : null,
      publicBookingEnabled: business.publicBookingMode !== "DISABLED",
      loyaltyEnabled: business.loyaltyEnabled,
      loyaltyStampsGoal: goal,
      loyaltyRewardTitle: business.loyaltyRewardTitle || "15% de descuento en tu siguiente visita",
    },
    client: {
      id: client.id,
      name: client.name,
      phone: client.phone,
      publicToken: client.publicToken,
      favoriteEmployeeId,
    },
    stamps: {
      current: loyaltyRow?.points ?? 0,
      goal,
      total: loyaltyRow?.totalStamps ?? 0,
      rewardsEarned: loyaltyRow?.rewardsEarned ?? 0,
    },
    coupons: coupons.map((c) => {
      const used = c.usedCount >= c.totalStock;
      const expired = !used && c.endDate < now;
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        category: c.category,
        type: c.type,
        value: c.value,
        used,
        expired,
        endDate: toMxYmd(c.endDate),
      };
    }),
    upcomingAppointments: upcoming.map((a) => ({
      id: a.id,
      date: toMxYmd(a.start),
      time: toMxTime(a.start),
      status: a.status,
      paymentStatus: a.paymentStatus,
      employeeName: `${a.employee.user.name} ${a.employee.user.lastName || ""}`.trim(),
      services: a.services.map((s) => s.service?.name || "Servicio").join(" + ") || "Cita",
      totalAmount: Number(a.totalAmount || 0),
    })),
    recentVisits: sales.map((s) => ({
      id: s.id,
      date: toMxYmd(s.completedAt || s.createdAt),
      employeeName: `${s.employee.user.name} ${s.employee.user.lastName || ""}`.trim(),
      services: s.items.map((i) => i.description).join(" + ") || "Servicio",
      total: Number(s.total || 0),
    })),
  };
}
