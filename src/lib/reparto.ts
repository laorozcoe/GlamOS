import "server-only";

import prisma from "@/lib/prisma2";
import type { CompensationType, ProductRevenuePool, RentPeriod } from "@prisma/client";

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Convierte "YYYY-MM-DD" a inicio/fin del día en horario de México (UTC-6). */
function rangoMexico(desde: string, hasta: string) {
  const inicio = new Date(`${desde}T00:00:00.000-06:00`);
  const fin = new Date(`${hasta}T23:59:59.999-06:00`);
  const [y1, m1, d1] = desde.split("-").map(Number);
  const [y2, m2, d2] = hasta.split("-").map(Number);
  const dateStart = new Date(y1, (m1 || 1) - 1, d1 || 1);
  const dateEnd = new Date(y2, (m2 || 1) - 1, d2 || 1);
  const msDay = 24 * 60 * 60 * 1000;
  const days = Math.max(1, Math.round((dateEnd.getTime() - dateStart.getTime()) / msDay) + 1);
  return { inicio, fin, dateStart, dateEnd, days };
}

function periodDivisor(period: RentPeriod): number {
  if (period === "MONTHLY") return 30;
  if (period === "BIWEEKLY") return 15;
  return 7;
}

export interface PartnerStatement {
  employeeId: string;
  name: string;
  /** Porcentaje efectivo aplicado en gastos y fondo común (0..100). */
  effectiveShare: number;
  /** Si fue capturado manual o repartido en partes iguales. */
  isEqualDefault: boolean;
  terminalNames: string[];
  salesCount: number;
  serviceGross: number;
  serviceNet: number;
  ownProductNet: number;
  cash: number;
  cardGross: number;
  cardNet: number;
  transfer: number;
  mpFee: number;
  /** Parte del fondo común (productos compartidos + rentas de silla). */
  sharedPoolIncomeShare: number;
  /** Cuota que le corresponde de los gastos compartidos del local. */
  expenseShare: number;
  /** Lo que esta socia ya pagó de su bolsa en gastos compartidos del periodo. */
  paidOutOfPocket: number;
  /** Utilidad neta real de la socia: ingresos netos + parte fondo común - parte gastos. */
  netProfit: number;
  /**
   * Balance de gastos compartidos:
   *   > 0: puso de más de su bolsa (le corresponde reembolso)
   *   < 0: debe aportar esa diferencia para cubrir su cuota de gastos
   */
  expenseBalance: number;
}

export interface ChairRentalStatement {
  employeeId: string;
  name: string;
  terminalNames: string[];
  salesCount: number;
  serviceGross: number;
  serviceNet: number;
  ownProductNet: number;
  cash: number;
  cardGross: number;
  cardNet: number;
  transfer: number;
  mpFee: number;
  chairRentAmount: number;
  chairRentPeriod: RentPeriod;
  chairRentPercent: number;
  /** Renta fija prorrateada al número de días del periodo consultado. */
  fixedRentDue: number;
  /** Renta por % sobre servicios netos (si se configuró). */
  percentRentDue: number;
  totalRentDue: number;
  /** Neto que le queda a la especialista tras cubrir su renta. */
  netForStylist: number;
}

export interface RepartoReport {
  desde: string;
  hasta: string;
  days: number;
  productRevenuePool: ProductRevenuePool;
  sharesSumWarning: boolean;
  totals: {
    sharedExpenses: number;
    personalExpenses: number;
    sharedExpensesFromSalon: number;
    sharedExpensesOutOfPocket: number;
    sharedExpensesOutOfPocketUnassigned: number;
    sharedProductPoolNet: number;
    chairRentIncome: number;
    sharedPoolTotal: number;
    totalPartnerServicesNet: number;
  };
  partners: PartnerStatement[];
  chairRentals: ChairRentalStatement[];
  employeesCount: number;
  sharedExpensesDetail: {
    id: string;
    concept: string;
    date: string;
    amount: number;
    source: string;
    categoryName: string;
    paidByName: string | null;
  }[];
}

/**
 * Calcula el Estado de Cuenta unificado del periodo para Copropietarias (PARTNER)
 * y Renta por Silla (CHAIR_RENTAL), respetando:
 *  - 100% de servicios netos (descontando comisión real MP) para cada socia/silla
 *  - Productos en fondo común (SHARED_POOL) o acreditados al vendedor (SELLER)
 *  - Gastos compartidos divididos por % editable (partes iguales por defecto)
 *  - Reembolso / aporte de gastos pagados de bolsa propia (Expense.paidByEmployeeId)
 */
export async function calcularReparto(
  businessId: string,
  desde: string,
  hasta: string
): Promise<RepartoReport> {
  const { inicio, fin, dateStart, dateEnd, days } = rangoMexico(desde, hasta);

  const [negocio, miembros, ventas, gastos] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId },
      select: { productRevenuePool: true },
    }),
    prisma.employee.findMany({
      where: { businessId, active: true, user: { active: true } },
      select: {
        id: true,
        compensationType: true,
        partnerShare: true,
        chairRentAmount: true,
        chairRentPeriod: true,
        chairRentPercent: true,
        user: { select: { name: true, lastName: true } },
        terminals: { where: { active: true }, select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.sale.findMany({
      where: {
        businessId,
        status: "COMPLETED",
        active: true,
        completedAt: { gte: inicio, lte: fin },
      },
      include: {
        items: { where: { active: true } },
        payments: { where: { active: true, status: "COMPLETED" } },
      },
    }),
    prisma.expense.findMany({
      where: {
        businessId,
        active: true,
        date: { gte: dateStart, lte: dateEnd },
      },
      include: {
        category: { select: { name: true } },
        paidByEmployee: {
          select: {
            id: true,
            user: { select: { name: true, lastName: true } },
          },
        },
      },
      orderBy: { date: "desc" },
    }),
  ]);

  const productRevenuePool: ProductRevenuePool = negocio?.productRevenuePool ?? "SHARED_POOL";

  // Acumulador de ventas por employeeId
  type SalesBucket = {
    salesCount: number;
    serviceGross: number;
    serviceNet: number;
    productGross: number;
    productNet: number;
    cash: number;
    cardGross: number;
    cardNet: number;
    transfer: number;
    mpFee: number;
  };

  const buckets = new Map<string, SalesBucket>();
  const getBucket = (empId: string): SalesBucket => {
    let b = buckets.get(empId);
    if (!b) {
      b = {
        salesCount: 0,
        serviceGross: 0,
        serviceNet: 0,
        productGross: 0,
        productNet: 0,
        cash: 0,
        cardGross: 0,
        cardNet: 0,
        transfer: 0,
        mpFee: 0,
      };
      buckets.set(empId, b);
    }
    return b;
  };

  let sharedProductPoolNet = 0;

  for (const venta of ventas) {
    const total = Number(venta.total || 0);
    const mpFee = Number(venta.mpFee || 0);

    // Separamos servicios vs productos respetando descuentos en proporción al subtotal bruto
    let rawService = 0;
    let rawProduct = 0;
    for (const item of venta.items) {
      const line = Number(item.price || 0) * Number(item.quantity || 1);
      if (item.productId) rawProduct += line;
      else rawService += line;
    }

    const rawSum = rawService + rawProduct;
    let serviceRatio = 1;
    let productRatio = 0;
    if (rawSum > 0) {
      serviceRatio = rawService / rawSum;
      productRatio = rawProduct / rawSum;
    }

    const serviceGross = total * serviceRatio;
    const productGross = total * productRatio;
    const serviceMpFee = mpFee * serviceRatio;
    const productMpFee = mpFee * productRatio;
    const serviceNet = Math.max(0, serviceGross - serviceMpFee);
    const productNet = Math.max(0, productGross - productMpFee);

    if (productRevenuePool === "SHARED_POOL") {
      sharedProductPoolNet += productNet;
    }

    // Qué proporción de esta venta cuenta para los totales de cobro de la persona
    const creditRatio = productRevenuePool === "SELLER" ? 1 : serviceRatio;

    const b = getBucket(venta.employeeId);
    if (creditRatio > 0) {
      b.salesCount += 1;
    }
    b.serviceGross += serviceGross;
    b.serviceNet += serviceNet;
    b.productGross += productGross;
    b.productNet += productNet;

    const attributedMpFee = mpFee * creditRatio;
    b.mpFee += attributedMpFee;

    let cashInSale = 0;
    let cardInSale = 0;
    let transferInSale = 0;
    for (const p of venta.payments) {
      const amt = Number(p.amount || 0);
      if (p.method === "CASH") cashInSale += amt;
      else if (p.method === "CARD") cardInSale += amt;
      else if (p.method === "TRANSFER") transferInSale += amt;
    }

    const creditedCash = cashInSale * creditRatio;
    const creditedCard = cardInSale * creditRatio;
    const creditedTransfer = transferInSale * creditRatio;

    b.cash += creditedCash;
    b.cardGross += creditedCard;
    b.cardNet += Math.max(0, creditedCard - attributedMpFee);
    b.transfer += creditedTransfer;
  }

  // Gastos compartidos vs personales
  const sharedExpensesList = gastos.filter((g) => g.scope !== "PERSONAL");
  const personalExpensesList = gastos.filter((g) => g.scope === "PERSONAL");

  const sharedExpensesTotal = round2(sharedExpensesList.reduce((acc, g) => acc + g.amount, 0));
  const personalExpensesTotal = round2(personalExpensesList.reduce((acc, g) => acc + g.amount, 0));

  let sharedExpensesFromSalon = 0;
  let sharedExpensesOutOfPocket = 0;
  let sharedExpensesOutOfPocketUnassigned = 0;
  const paidByMap = new Map<string, number>();

  for (const g of sharedExpensesList) {
    if (g.source === "OWNER") {
      sharedExpensesOutOfPocket += g.amount;
      if (g.paidByEmployeeId) {
        paidByMap.set(g.paidByEmployeeId, (paidByMap.get(g.paidByEmployeeId) ?? 0) + g.amount);
      } else {
        sharedExpensesOutOfPocketUnassigned += g.amount;
      }
    } else {
      sharedExpensesFromSalon += g.amount;
    }
  }

  // Separar integrantes por esquema
  const partnerMembers = miembros.filter((m) => (m.compensationType as CompensationType) === "PARTNER");
  const rentalMembers = miembros.filter((m) => (m.compensationType as CompensationType) === "CHAIR_RENTAL");
  const employeeMembers = miembros.filter((m) => (m.compensationType as CompensationType) === "EMPLOYEE");

  // 1. Renta por silla (su renta entra al fondo común del salón)
  let totalChairRentIncome = 0;
  const chairRentals: ChairRentalStatement[] = rentalMembers.map((m) => {
    const b = getBucket(m.id);
    const ownProductNet = productRevenuePool === "SELLER" ? b.productNet : 0;
    const fixedRentDue =
      m.chairRentAmount > 0
        ? round2((m.chairRentAmount / periodDivisor(m.chairRentPeriod)) * days)
        : 0;
    const percentRentDue =
      m.chairRentPercent > 0 ? round2((b.serviceNet * m.chairRentPercent) / 100) : 0;
    const totalRentDue = round2(fixedRentDue + percentRentDue);
    totalChairRentIncome += totalRentDue;

    return {
      employeeId: m.id,
      name: `${m.user.name} ${m.user.lastName}`.trim(),
      terminalNames: m.terminals.map((t) => t.name),
      salesCount: b.salesCount,
      serviceGross: round2(b.serviceGross),
      serviceNet: round2(b.serviceNet),
      ownProductNet: round2(ownProductNet),
      cash: round2(b.cash),
      cardGross: round2(b.cardGross),
      cardNet: round2(b.cardNet),
      transfer: round2(b.transfer),
      mpFee: round2(b.mpFee),
      chairRentAmount: m.chairRentAmount,
      chairRentPeriod: m.chairRentPeriod,
      chairRentPercent: m.chairRentPercent,
      fixedRentDue,
      percentRentDue,
      totalRentDue,
      netForStylist: round2(b.serviceNet + ownProductNet - totalRentDue),
    };
  });

  // 2. Porcentajes efectivos de copropietarias (editable con reparto igual por defecto)
  const explicitPartners = partnerMembers.filter((p) => p.partnerShare != null && p.partnerShare > 0);
  const autoPartners = partnerMembers.filter((p) => p.partnerShare == null || p.partnerShare <= 0);
  const sumExplicit = explicitPartners.reduce((acc, p) => acc + Number(p.partnerShare || 0), 0);

  let sharesSumWarning = false;
  const shareByPartnerId = new Map<string, { effective: number; isEqualDefault: boolean }>();

  if (partnerMembers.length > 0) {
    if (autoPartners.length === partnerMembers.length) {
      // Todas en automático: reparto igual exacto
      const equal = 100 / partnerMembers.length;
      for (const p of partnerMembers) {
        shareByPartnerId.set(p.id, { effective: equal, isEqualDefault: true });
      }
    } else if (autoPartners.length > 0) {
      // Mezcla: las explícitas conservan su % y el resto se reparte en partes iguales
      const remaining = Math.max(0, 100 - sumExplicit);
      const eachAuto = remaining / autoPartners.length;
      if (sumExplicit > 100.01) sharesSumWarning = true;
      for (const p of explicitPartners) {
        shareByPartnerId.set(p.id, { effective: Number(p.partnerShare), isEqualDefault: false });
      }
      for (const p of autoPartners) {
        shareByPartnerId.set(p.id, { effective: eachAuto, isEqualDefault: true });
      }
    } else {
      // Todas con % explícito: si no suman 100%, normalizamos proporcionalmente y avisamos
      if (Math.abs(sumExplicit - 100) > 0.1) sharesSumWarning = true;
      for (const p of explicitPartners) {
        const normalized = sumExplicit > 0 ? (Number(p.partnerShare) / sumExplicit) * 100 : 100 / partnerMembers.length;
        shareByPartnerId.set(p.id, { effective: normalized, isEqualDefault: false });
      }
    }
  }

  const sharedPoolTotal = round2(sharedProductPoolNet + totalChairRentIncome);
  let totalPartnerServicesNet = 0;

  const partners: PartnerStatement[] = partnerMembers.map((p) => {
    const b = getBucket(p.id);
    const shareInfo = shareByPartnerId.get(p.id) ?? { effective: 0, isEqualDefault: true };
    const ratio = shareInfo.effective / 100;

    const ownProductNet = productRevenuePool === "SELLER" ? b.productNet : 0;
    const sharedPoolIncomeShare = round2(sharedPoolTotal * ratio);
    const expenseShare = round2(sharedExpensesTotal * ratio);
    const paidOutOfPocket = round2(paidByMap.get(p.id) ?? 0);
    const netProfit = round2(b.serviceNet + ownProductNet + sharedPoolIncomeShare - expenseShare);
    const expenseBalance = round2(paidOutOfPocket - expenseShare);

    totalPartnerServicesNet += b.serviceNet;

    return {
      employeeId: p.id,
      name: `${p.user.name} ${p.user.lastName}`.trim(),
      effectiveShare: round2(shareInfo.effective),
      isEqualDefault: shareInfo.isEqualDefault,
      terminalNames: p.terminals.map((t) => t.name),
      salesCount: b.salesCount,
      serviceGross: round2(b.serviceGross),
      serviceNet: round2(b.serviceNet),
      ownProductNet: round2(ownProductNet),
      cash: round2(b.cash),
      cardGross: round2(b.cardGross),
      cardNet: round2(b.cardNet),
      transfer: round2(b.transfer),
      mpFee: round2(b.mpFee),
      sharedPoolIncomeShare,
      expenseShare,
      paidOutOfPocket,
      netProfit,
      expenseBalance,
    };
  });

  return {
    desde,
    hasta,
    days,
    productRevenuePool,
    sharesSumWarning,
    totals: {
      sharedExpenses: sharedExpensesTotal,
      personalExpenses: personalExpensesTotal,
      sharedExpensesFromSalon: round2(sharedExpensesFromSalon),
      sharedExpensesOutOfPocket: round2(sharedExpensesOutOfPocket),
      sharedExpensesOutOfPocketUnassigned: round2(sharedExpensesOutOfPocketUnassigned),
      sharedProductPoolNet: round2(sharedProductPoolNet),
      chairRentIncome: round2(totalChairRentIncome),
      sharedPoolTotal,
      totalPartnerServicesNet: round2(totalPartnerServicesNet),
    },
    partners,
    chairRentals,
    employeesCount: employeeMembers.length,
    sharedExpensesDetail: sharedExpensesList.map((g) => ({
      id: g.id,
      concept: g.concept,
      date: new Date(g.date).toISOString().slice(0, 10),
      amount: g.amount,
      source: g.source,
      categoryName: g.category?.name ?? "Sin categoría",
      paidByName: g.paidByEmployee?.user
        ? `${g.paidByEmployee.user.name} ${g.paidByEmployee.user.lastName}`.trim()
        : null,
    })),
  };
}
