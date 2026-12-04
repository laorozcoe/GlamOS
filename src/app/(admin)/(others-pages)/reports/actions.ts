"use server";

import prisma from "@/lib/prisma2";
import { requireBusiness } from "@/lib/session";

const MX_TZ = "America/Mexico_City";

function saleDateFilter(startDate: Date, endDate: Date) {
  return {
    OR: [
      { completedAt: { gte: startDate, lte: endDate } },
      { completedAt: null, createdAt: { gte: startDate, lte: endDate } },
    ],
  };
}

function mxHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MX_TZ,
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return Number.isFinite(h) ? h % 24 : 0;
}

export async function getFinancialMetrics(startDate: Date, endDate: Date) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) return null;
  const businessId = business.id;

  const sales = await prisma.sale.findMany({
    where: {
      businessId,
      status: "COMPLETED",
      active: true,
      ...saleDateFilter(startDate, endDate),
    },
    include: {
      payments: {
        where: { status: "COMPLETED", active: true },
      },
      employee: { select: { user: { select: { name: true, lastName: true } } } },
      client: { select: { name: true } },
    },
  });

  const totalRevenue = sales.reduce((acc, sale) => acc + sale.total, 0);
  const averageTicket = sales.length > 0 ? totalRevenue / sales.length : 0;

  const paymentMethods: Record<string, number> = {
    Efectivo: 0,
    Tarjeta: 0,
    Transferencia: 0,
  };
  sales.forEach((s) => {
    s.payments.forEach((p) => {
      if (p.method === "CASH") paymentMethods.Efectivo += p.amount;
      if (p.method === "CARD") paymentMethods.Tarjeta += p.amount;
      if (p.method === "TRANSFER") paymentMethods.Transferencia += p.amount;
    });
  });
  const paymentMethodsDistribution = Object.keys(paymentMethods).map((k) => ({
    name: k,
    value: paymentMethods[k],
  }));

  const salesByDayMap: Record<string, number> = {};
  sales.forEach((s) => {
    const effectiveDate = s.completedAt ?? s.createdAt;
    const d = new Intl.DateTimeFormat("en-CA", {
      timeZone: MX_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(effectiveDate);
    salesByDayMap[d] = (salesByDayMap[d] || 0) + s.total;
  });
  const salesByDay = Object.keys(salesByDayMap)
    .map((k) => ({ date: k, amount: salesByDayMap[k] }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const detailedSales = sales.map((s) => ({
    folio: s.folio,
    total: s.total,
    payments: s.payments.map((p) => ({ method: p.method, amount: p.amount })),
    mpFee: s.mpFee,
    mpNetReceived: s.mpNetReceived,
    createdAt: s.completedAt ?? s.createdAt,
    employeeName: s.employee?.user
      ? `${s.employee.user.name} ${s.employee.user.lastName}`.trim()
      : "Desconocido",
    clientName: s.client?.name || "Público General",
  }));

  return {
    totalRevenue,
    paymentMethodsDistribution,
    averageTicket,
    salesByDay,
    detailedSales,
  };
}

export async function getClientMetrics(startDate: Date, endDate: Date) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) return null;
  const businessId = business.id;

  const newClientsCount = await prisma.client.count({
    where: {
      businessId,
      createdAt: { gte: startDate, lte: endDate },
      active: true,
    },
  });

  const allSales = await prisma.sale.findMany({
    where: {
      businessId,
      status: "COMPLETED",
      active: true,
    },
    select: {
      id: true,
      total: true,
      createdAt: true,
      completedAt: true,
      client: { select: { id: true, name: true, phone: true } },
      appointment: { select: { guestName: true, guestPhone: true } },
    },
  });

  const clientStats = new Map<
    string,
    {
      id: string;
      name: string;
      phone: string;
      totalSpent: number;
      visitsCount: number;
      firstVisit: Date;
      visitsInRange: number;
    }
  >();
  let returningClientsCount = 0;

  for (const sale of allSales) {
    const effectiveDate = sale.completedAt ?? sale.createdAt;
    const clientName = sale.client?.name || sale.appointment?.guestName || "Público General";
    const clientPhone = sale.client?.phone || sale.appointment?.guestPhone || "";
    let clientIdKey = sale.client?.id || clientName.toLowerCase().trim();

    if (clientIdKey === "público general" || clientIdKey === "") {
      clientIdKey = "publico_general_" + sale.id;
    }

    if (!clientStats.has(clientIdKey)) {
      clientStats.set(clientIdKey, {
        id: clientIdKey,
        name: clientName,
        phone: clientPhone,
        totalSpent: 0,
        visitsCount: 0,
        firstVisit: effectiveDate,
        visitsInRange: 0,
      });
    }

    const stats = clientStats.get(clientIdKey)!;
    if (effectiveDate < stats.firstVisit) {
      stats.firstVisit = effectiveDate;
    }

    if (effectiveDate >= startDate && effectiveDate <= endDate) {
      stats.totalSpent += sale.total;
      stats.visitsCount += 1;
      stats.visitsInRange += 1;
    }
  }

  const clientsInRange = Array.from(clientStats.values()).filter((c) => c.visitsInRange > 0);

  for (const client of clientsInRange) {
    if (client.firstVisit < startDate) {
      returningClientsCount++;
    }
  }

  const topClients = clientsInRange
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 10)
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      totalSpent: c.totalSpent,
      visitsCount: c.visitsCount,
    }));

  return {
    newClientsCount,
    returningClientsCount,
    topClients,
  };
}

export async function getEmployeeMetrics(startDate: Date, endDate: Date) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) return null;
  const businessId = business.id;

  const sales = await prisma.sale.findMany({
    where: {
      businessId,
      status: "COMPLETED",
      active: true,
      ...saleDateFilter(startDate, endDate),
    },
    select: {
      total: true,
      employeeId: true,
      items: {
        select: { quantity: true },
      },
    },
  });

  const employeeStats: Record<
    string,
    { id: string; revenueGenerated: number; servicesCount: number }
  > = {};
  sales.forEach((s) => {
    if (!employeeStats[s.employeeId]) {
      employeeStats[s.employeeId] = {
        id: s.employeeId,
        revenueGenerated: 0,
        servicesCount: 0,
      };
    }
    employeeStats[s.employeeId].revenueGenerated += s.total;
    s.items.forEach((i) => {
      employeeStats[s.employeeId].servicesCount += i.quantity;
    });
  });

  const employeeIds = Object.keys(employeeStats);
  const employees = await prisma.employee.findMany({
    where: { id: { in: employeeIds } },
    include: { user: { select: { name: true, lastName: true } } },
  });

  const employeeProductivity = employees
    .map((emp) => ({
      id: emp.id,
      name: `${emp.user.name} ${emp.user.lastName}`.trim(),
      servicesCount: employeeStats[emp.id].servicesCount,
      revenueGenerated: employeeStats[emp.id].revenueGenerated,
    }))
    .sort((a, b) => b.revenueGenerated - a.revenueGenerated);

  return { employeeProductivity };
}

export async function getOperationMetrics(startDate: Date, endDate: Date) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) return null;
  const businessId = business.id;

  const saleItems = await prisma.saleItem.findMany({
    where: {
      sale: {
        businessId,
        status: "COMPLETED",
        active: true,
        ...saleDateFilter(startDate, endDate),
      },
      active: true,
    },
    select: {
      description: true,
      quantity: true,
      price: true,
    },
  });

  const serviceStats: Record<
    string,
    { name: string; quantitySold: number; revenueGenerated: number }
  > = {};
  saleItems.forEach((i) => {
    if (!serviceStats[i.description]) {
      serviceStats[i.description] = {
        name: i.description,
        quantitySold: 0,
        revenueGenerated: 0,
      };
    }
    serviceStats[i.description].quantitySold += i.quantity;
    serviceStats[i.description].revenueGenerated += i.price * i.quantity;
  });

  const topServices = Object.values(serviceStats)
    .sort((a, b) => b.quantitySold - a.quantitySold)
    .slice(0, 5);

  const sales = await prisma.sale.findMany({
    where: {
      businessId,
      status: "COMPLETED",
      active: true,
      ...saleDateFilter(startDate, endDate),
    },
    select: {
      createdAt: true,
      completedAt: true,
    },
  });

  const hourCounts = new Array<number>(24).fill(0);
  sales.forEach((s) => {
    const hour = mxHour(s.completedAt ?? s.createdAt);
    hourCounts[hour]++;
  });

  const peakHours = hourCounts.map((count, hour) => ({ hour, count }));

  return { topServices, peakHours };
}
