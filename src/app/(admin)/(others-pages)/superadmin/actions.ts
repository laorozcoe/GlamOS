"use server";

import prisma from "@/lib/prisma2";
import { checkIsSuperAdmin, requireSuperAdmin } from "@/lib/superadmin";
import { hashPassword } from "@/lib/hashPassword";
import { deTextoFecha } from "@/lib/periodo";
import { getBusinessLogoSrc } from "@/lib/businessLogo";
import { processLogoInput } from "@/lib/businessLogoServer";
import { revalidatePath } from "next/cache";
import type { SubscriptionStatus } from "@prisma/client";

export interface SuperAdminPaymentRow {
  id: string;
  amount: number;
  method: string;
  periodStart: string;
  periodEnd: string;
  paidAt: string;
  notes: string | null;
}

export interface SuperAdminSalonRow {
  id: string;
  name: string;
  slug: string;
  logoSrc: string;
  logoFallbackSrc: string;
  hasCustomLogo: boolean;
  phone: string | null;
  active: boolean;
  createdAt: string;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string | null;
  paidUntil: string | null;
  monthlyPrice: number;
  billingNotes: string | null;
  daysRemaining: number | null;
  health: "LIFETIME" | "OK" | "EXPIRING" | "OVERDUE" | "SUSPENDED";
  employeesCount: number;
  salesCount: number;
  payments: SuperAdminPaymentRow[];
}

export interface SuperAdminOverview {
  kpis: {
    totalSalons: number;
    inTrial: number;
    attentionNeeded: number;
    collectedThisMonth: number;
    expectedMrr: number;
  };
  salons: SuperAdminSalonRow[];
}

function toYmd(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function diffDaysFromToday(target: Date | null | undefined): number | null {
  if (!target) return null;
  const nowMx = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const targetMx = toYmd(target);
  if (!targetMx) return null;
  const [ny, nm, nd] = nowMx.split("-").map(Number);
  const [ty, tm, td] = targetMx.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(ny, nm - 1, nd)) / 86400000);
}

export async function isCurrentUserSuperAdmin(): Promise<boolean> {
  const res = await checkIsSuperAdmin();
  return res.isSuperAdmin;
}

export async function getSuperAdminOverview(): Promise<SuperAdminOverview> {
  await requireSuperAdmin();

  const now = new Date();
  const nowMx = now.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const [ymY, ymM] = nowMx.split("-").map(Number);
  const monthStart = deTextoFecha(`${ymY}-${String(ymM).padStart(2, "0")}-01`);

  const [businesses, monthPayments] = await Promise.all([
    prisma.business.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        _count: {
          select: {
            employees: { where: { active: true } },
            sales: { where: { active: true, status: "COMPLETED" } },
          },
        },
        subscriptionPayments: {
          orderBy: { paidAt: "desc" },
          take: 6,
        },
      },
    }),
    prisma.subscriptionPayment.aggregate({
      where: { paidAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
  ]);

  let inTrial = 0;
  let attentionNeeded = 0;
  let expectedMrr = 0;

  const salons: SuperAdminSalonRow[] = businesses.map((b) => {
    const status = b.subscriptionStatus;
    const dueDate = status === "TRIAL" ? b.trialEndsAt : b.paidUntil;
    const daysRemaining = status === "LIFETIME" ? null : diffDaysFromToday(dueDate);

    let health: SuperAdminSalonRow["health"] = "OK";
    if (status === "LIFETIME") {
      health = "LIFETIME";
    } else if (status === "SUSPENDED" || !b.active) {
      health = "SUSPENDED";
      attentionNeeded += 1;
    } else if (status === "PAST_DUE" || (daysRemaining !== null && daysRemaining < 0)) {
      health = "OVERDUE";
      attentionNeeded += 1;
    } else if (daysRemaining !== null && daysRemaining <= 5) {
      health = "EXPIRING";
      attentionNeeded += 1;
    }

    if (status === "TRIAL") inTrial += 1;
    if (status === "ACTIVE" && b.active) {
      expectedMrr += Number(b.monthlyPrice || 0);
    }

    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      logoSrc: getBusinessLogoSrc(b, "sidebar"),
      logoFallbackSrc: getBusinessLogoSrc({ slug: b.slug, logoUrl: null }, "sidebar"),
      hasCustomLogo: Boolean(b.logoUrl),
      phone: b.phone,
      active: b.active,
      createdAt: toYmd(b.createdAt) || "",
      subscriptionStatus: status,
      trialEndsAt: toYmd(b.trialEndsAt),
      paidUntil: toYmd(b.paidUntil),
      monthlyPrice: Number(b.monthlyPrice || 0),
      billingNotes: b.billingNotes,
      daysRemaining,
      health,
      employeesCount: b._count.employees,
      salesCount: b._count.sales,
      payments: b.subscriptionPayments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        periodStart: toYmd(p.periodStart) || "",
        periodEnd: toYmd(p.periodEnd) || "",
        paidAt: toYmd(p.paidAt) || "",
        notes: p.notes,
      })),
    };
  });

  return {
    kpis: {
      totalSalons: salons.filter((s) => s.active).length,
      inTrial,
      attentionNeeded,
      collectedThisMonth: Number(monthPayments._sum.amount || 0),
      expectedMrr,
    },
    salons,
  };
}

export async function createSalonOnboarding(input: {
  salonName: string;
  slug: string;
  phone?: string;
  monthlyPrice?: number;
  trialDays?: number;
  billingNotes?: string;
  adminName: string;
  adminLastName?: string;
  adminEmail: string;
  adminPassword: string;
  logoDataUrl?: string | null;
}) {
  await requireSuperAdmin();

  const salonName = String(input.salonName || "").trim();
  const slug = String(input.slug || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const adminName = String(input.adminName || "").trim();
  const adminLastName = String(input.adminLastName || "").trim();
  const adminEmail = String(input.adminEmail || "").trim().toLowerCase();
  const adminPassword = String(input.adminPassword || "").trim();

  if (salonName.length < 2) throw new Error("Escribe el nombre del salón.");
  if (slug.length < 2) throw new Error("El subdominio (slug) debe tener al menos 2 caracteres.");
  if (!adminName) throw new Error("Escribe el nombre del usuario administrador.");
  if (!adminEmail || !adminEmail.includes("@")) throw new Error("Escribe un correo válido.");
  if (adminPassword.length < 6) throw new Error("La contraseña inicial debe tener al menos 6 caracteres.");

  const existingSlug = await prisma.business.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (existingSlug) {
    throw new Error(`El subdominio "${slug}" ya existe. Elige otro.`);
  }

  const trialDays = Math.max(0, Math.min(180, Math.round(Number(input.trialDays ?? 30))));
  const monthlyPrice = Math.max(0, Number(input.monthlyPrice ?? 499) || 0);
  const trialEndsAt = trialDays > 0 ? new Date(Date.now() + trialDays * 86400000) : null;

  let processedLogoUrl: string | null = null;
  if (typeof input.logoDataUrl === "string" && input.logoDataUrl.trim()) {
    processedLogoUrl = await processLogoInput(slug, { dataUrl: input.logoDataUrl.trim() });
  }

  const business = await prisma.business.create({
    data: {
      name: salonName,
      slug,
      logoUrl: processedLogoUrl,
      phone: (input.phone || "").trim() || null,
      openHour: 9,
      closeHour: 20,
      subscriptionStatus: trialDays > 0 ? "TRIAL" : "ACTIVE",
      trialEndsAt,
      monthlyPrice,
      billingNotes: (input.billingNotes || "").trim().slice(0, 300) || null,
      publicBookingMode: "REQUEST_ONLY",
      loyaltyEnabled: true,
    },
    select: { id: true, slug: true, name: true },
  });

  // Crear o reutilizar el User del administrador inicial
  let user = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });

  if (!user) {
    const hashed = await hashPassword(adminPassword);
    const username = `${adminName.toLowerCase().replace(/[^a-z0-9]/g, "")}${Math.floor(
      10 + Math.random() * 89
    )}`;
    user = await prisma.user.create({
      data: {
        name: adminName,
        lastName: adminLastName || "Admin",
        username,
        email: adminEmail,
        password: hashed,
        phone: (input.phone || "").trim() || null,
        active: true,
      },
      select: { id: true },
    });

    await prisma.account.create({
      data: {
        id: crypto.randomUUID(),
        accountId: adminEmail,
        providerId: "credential",
        userId: user.id,
        password: hashed,
      },
    });
  }

  await prisma.employee.create({
    data: {
      businessId: business.id,
      userId: user.id,
      role: "ADMIN",
      bookable: true,
      inPayroll: false,
      compensationType: "PARTNER",
      canCreateAppointments: true,
      canViewClientData: true,
      active: true,
    },
  });

  revalidatePath("/superadmin");
  return { ok: true, business };
}

export async function registerSubscriptionPayment(input: {
  businessId: string;
  amount: number;
  months?: number;
  method?: string;
  notes?: string;
}) {
  await requireSuperAdmin();

  const biz = await prisma.business.findUnique({
    where: { id: input.businessId },
    select: { id: true, paidUntil: true, trialEndsAt: true, monthlyPrice: true },
  });
  if (!biz) throw new Error("Salón no encontrado.");

  const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
  if (amount <= 0) throw new Error("El monto debe ser mayor a cero.");

  const months = Math.max(1, Math.min(24, Math.round(Number(input.months) || 1)));
  const now = new Date();
  // Si aún tiene días vigentes pagados o de prueba, sumamos desde ahí; si ya venció, desde hoy
  const anchor =
    biz.paidUntil && biz.paidUntil > now
      ? biz.paidUntil
      : biz.trialEndsAt && biz.trialEndsAt > now
      ? biz.trialEndsAt
      : now;

  const periodStart = new Date(anchor);
  const periodEnd = new Date(anchor);
  periodEnd.setMonth(periodEnd.getMonth() + months);

  const method = ["TRANSFER", "CASH", "CARD", "MP_LINK"].includes(String(input.method))
    ? String(input.method)
    : "TRANSFER";

  await prisma.$transaction([
    prisma.subscriptionPayment.create({
      data: {
        businessId: biz.id,
        amount,
        method,
        periodStart,
        periodEnd,
        notes: (input.notes || "").trim().slice(0, 300) || null,
        paidAt: now,
      },
    }),
    prisma.business.update({
      where: { id: biz.id },
      data: {
        subscriptionStatus: "ACTIVE",
        paidUntil: periodEnd,
        active: true,
      },
    }),
  ]);

  revalidatePath("/superadmin");
  return { ok: true, paidUntil: toYmd(periodEnd) };
}

export async function updateSalonSubscription(input: {
  businessId: string;
  subscriptionStatus: SubscriptionStatus;
  monthlyPrice: number;
  trialEndsAt?: string | null;
  paidUntil?: string | null;
  billingNotes?: string | null;
}) {
  await requireSuperAdmin();

  const validStatuses: SubscriptionStatus[] = [
    "TRIAL",
    "ACTIVE",
    "PAST_DUE",
    "SUSPENDED",
    "LIFETIME",
  ];
  const status = validStatuses.includes(input.subscriptionStatus)
    ? input.subscriptionStatus
    : "ACTIVE";

  await prisma.business.update({
    where: { id: input.businessId },
    data: {
      subscriptionStatus: status,
      monthlyPrice: Math.max(0, Number(input.monthlyPrice) || 0),
      trialEndsAt: input.trialEndsAt ? deTextoFecha(input.trialEndsAt) : null,
      paidUntil: input.paidUntil ? deTextoFecha(input.paidUntil) : null,
      billingNotes: (input.billingNotes || "").trim().slice(0, 300) || null,
    },
  });

  revalidatePath("/superadmin");
  return { ok: true };
}
