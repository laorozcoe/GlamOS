"use server";

import prisma from "@/lib/prisma2";
import { requireSession, requireBusiness } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { rangoSemana } from "@/lib/periodo";
import { calcularReparto } from "@/lib/reparto";
import type { ExpenseSource, ExpenseScope } from "@prisma/client";

/** Categorías con las que arranca un salón que nunca capturó un gasto. */
const CATEGORIAS_INICIALES = [
  "Renta",
  "Servicios (luz, agua, internet)",
  "Materia prima",
  "Mantenimiento",
  "Publicidad",
  "Comisiones bancarias",
  "Otros",
];

export type DatosGasto = {
  categoryId?: string | null;
  concept: string;
  amount: number;
  /** "YYYY-MM-DD" */
  date: string;
  source: ExpenseSource;
  scope?: ExpenseScope;
  paidByEmployeeId?: string | null;
  supplier?: string | null;
  invoiceRef?: string | null;
  notes?: string | null;
};

/** "YYYY-MM-DD" a Date local, sin el corrimiento de `new Date("2026-09-06")`. */
function deTexto(fecha: string): Date {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function limpiar(datos: DatosGasto) {
  const concept = datos.concept?.trim();
  const amount = Math.round((Number(datos.amount) || 0) * 100) / 100;

  if (!concept) throw new Error("El gasto necesita un concepto.");
  if (amount <= 0) throw new Error("El monto debe ser mayor a cero.");
  if (!datos.date) throw new Error("El gasto necesita una fecha.");

  const source: ExpenseSource = datos.source ?? "CASH";
  const scope: ExpenseScope = datos.scope === "PERSONAL" ? "PERSONAL" : "SHARED";

  return {
    concept,
    amount,
    date: deTexto(datos.date),
    source,
    scope,
    paidByEmployeeId: source === "OWNER" ? (datos.paidByEmployeeId || null) : null,
    categoryId: datos.categoryId || null,
    supplier: datos.supplier?.trim() || null,
    invoiceRef: datos.invoiceRef?.trim() || null,
    notes: datos.notes?.trim() || null,
  };
}

/**
 * Las categorías del salón. La primera vez las crea, para que nadie tenga que
 * inventarse la lista antes de capturar su primer gasto.
 */
export async function getExpenseCategories() {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);

  const existentes = await prisma.expenseCategory.findMany({
    where: { businessId: business.id },
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  if (existentes.length > 0) return existentes;

  await prisma.expenseCategory.createMany({
    data: CATEGORIAS_INICIALES.map((name, i) => ({
      businessId: business.id,
      name,
      sortOrder: i,
    })),
  });

  return prisma.expenseCategory.findMany({
    where: { businessId: business.id },
    orderBy: [{ sortOrder: "asc" }],
  });
}

export async function createExpenseCategory(name: string) {
  const business = await requireBusiness(["ADMIN"]);
  const limpio = name.trim();
  if (!limpio) throw new Error("La categoría necesita un nombre.");

  const creada = await prisma.expenseCategory.create({
    data: { businessId: business.id, name: limpio, sortOrder: 99 },
  });
  revalidatePath("/dinero/gastos");
  return creada;
}

export async function getExpenseMembers() {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  const rows = await prisma.employee.findMany({
    where: { businessId: business.id, active: true, user: { active: true } },
    select: {
      id: true,
      compensationType: true,
      user: { select: { name: true, lastName: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    name: `${r.user.name} ${r.user.lastName}`.trim(),
    compensationType: r.compensationType,
  }));
}

export async function getExpenses(desde: string, hasta: string) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);

  return prisma.expense.findMany({
    where: {
      businessId: business.id,
      active: true,
      date: { gte: deTexto(desde), lte: deTexto(hasta) },
    },
    include: {
      category: true,
      createdBy: {
        select: {
          id: true,
          user: { select: { id: true, name: true, lastName: true } },
        },
      },
      paidByEmployee: {
        select: {
          id: true,
          user: { select: { id: true, name: true, lastName: true } },
        },
      },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

async function assertExpenseCategoryBelongs(businessId: string, categoryId?: string | null) {
  if (!categoryId) return;
  const cat = await prisma.expenseCategory.findFirst({
    where: { id: categoryId, businessId },
    select: { id: true },
  });
  if (!cat) throw new Error("La categoría de gasto no pertenece a este salón.");
}

async function assertEmployeeBelongsToBusiness(businessId: string, employeeId?: string | null) {
  if (!employeeId) return;
  const emp = await prisma.employee.findFirst({
    where: { id: employeeId, businessId, active: true },
    select: { id: true },
  });
  if (!emp) throw new Error("La persona seleccionada no pertenece a este salón.");
}

export async function createExpense(datos: DatosGasto) {
  const ctx = await requireSession(["ADMIN", "RECEPTION"]);
  const limpio = limpiar(datos);
  await assertExpenseCategoryBelongs(ctx.business.id, limpio.categoryId);
  await assertEmployeeBelongsToBusiness(ctx.business.id, limpio.paidByEmployeeId);

  const creado = await prisma.expense.create({
    data: { ...limpio, businessId: ctx.business.id, createdById: ctx.employeeId },
  });

  revalidatePath("/dinero");
  return creado;
}

export async function updateExpense(id: string, datos: DatosGasto) {
  const business = await requireBusiness(["ADMIN"]);
  const limpio = limpiar(datos);
  await assertExpenseCategoryBelongs(business.id, limpio.categoryId);
  await assertEmployeeBelongsToBusiness(business.id, limpio.paidByEmployeeId);

  // El where lleva businessId ademas del id: una Server Action es un endpoint
  // publico y sin eso bastaria con mandar el id de un gasto de otro salon.
  const { count } = await prisma.expense.updateMany({
    where: { id, businessId: business.id },
    data: limpio,
  });
  if (count === 0) throw new Error("Ese gasto no existe en este salón.");

  revalidatePath("/dinero");
  return { ok: true };
}

/** Baja lógica: un gasto borrado de verdad desaparece de reportes ya impresos. */
export async function deleteExpense(id: string) {
  const business = await requireBusiness(["ADMIN"]);

  const { count } = await prisma.expense.updateMany({
    where: { id, businessId: business.id },
    data: { active: false },
  });
  if (count === 0) throw new Error("Ese gasto no existe en este salón.");

  revalidatePath("/dinero");
  return { ok: true };
}

// ── Plantillas ──────────────────────────────────────────────────────────────

export async function getExpenseTemplates() {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  return prisma.expenseTemplate.findMany({
    where: { businessId: business.id, active: true },
    include: { category: true },
    orderBy: { concept: "asc" },
  });
}

export async function createExpenseTemplate(datos: {
  concept: string;
  amount: number;
  source: ExpenseSource;
  categoryId?: string | null;
  supplier?: string | null;
}) {
  const business = await requireBusiness(["ADMIN"]);
  const concept = datos.concept?.trim();
  if (!concept) throw new Error("La plantilla necesita un concepto.");

  const creada = await prisma.expenseTemplate.create({
    data: {
      businessId: business.id,
      concept,
      amount: Math.max(0, Number(datos.amount) || 0),
      source: datos.source ?? "CASH",
      categoryId: datos.categoryId || null,
      supplier: datos.supplier?.trim() || null,
    },
  });
  revalidatePath("/dinero/gastos");
  return creada;
}

export async function deleteExpenseTemplate(id: string) {
  const business = await requireBusiness(["ADMIN"]);
  await prisma.expenseTemplate.updateMany({
    where: { id, businessId: business.id },
    data: { active: false },
  });
  revalidatePath("/dinero/gastos");
  return { ok: true };
}

// ── Resumen ─────────────────────────────────────────────────────────────────

/**
 * Ingresos, gastos y utilidad de un periodo.
 *
 * Los ingresos son las VENTAS cobradas en el periodo, no los pagos recibidos:
 * un anticipo de hoy por un servicio del mes que viene todavia no es un
 * ingreso ganado. El corte de caja si mira los pagos, porque ahi la pregunta
 * es otra -cuanto dinero hay en el cajon-.
 *
 * El costo de personal sale de las NOMINAS CERRADAS del periodo, que es lo
 * que de verdad se pago. Las semanas sin cerrar se cuentan aparte y se avisan,
 * en vez de mezclar pagado con estimado.
 */
export async function getResumenDinero(desde: string, hasta: string) {
  const business = await requireBusiness(["ADMIN"]);
  const inicio = deTexto(desde);
  const fin = deTexto(hasta);
  fin.setHours(23, 59, 59, 999);

  const [ventas, cobros, gastos, periodos, negocio] = await Promise.all([
    // Por `completedAt`: cuando se dio el servicio y se termino de cobrar.
    // Con anticipos, `createdAt` es el dia en que se agendo, que puede ser de
    // otro mes. Las ventas viejas traen completedAt copiado de createdAt.
    prisma.sale.aggregate({
      where: {
        businessId: business.id,
        status: "COMPLETED",
        active: true,
        completedAt: { gte: inicio, lte: fin },
      },
      _sum: { total: true, discount: true },
      _count: true,
    }),
    // Como entro el dinero. Se cuentan los PAGOS por su propia fecha, no las
    // ventas: es la misma regla del corte de caja, y es la unica que responde
    // "cuanto efectivo, cuanta tarjeta, cuanta transferencia" sin mentir
    // cuando un anticipo se cobra un dia y el resto otro.
    prisma.payment.groupBy({
      by: ["method"],
      where: {
        businessId: business.id,
        status: "COMPLETED",
        active: true,
        createdAt: { gte: inicio, lte: fin },
        sale: { active: true, status: { notIn: ["CANCELLED", "REFUNDED"] } },
      },
      _sum: { amount: true },
    }),
    prisma.expense.findMany({
      where: {
        businessId: business.id,
        active: true,
        date: { gte: inicio, lte: fin },
      },
      include: { category: true },
    }),
    prisma.payrollPeriod.findMany({
      where: {
        businessId: business.id,
        periodStart: { gte: inicio, lte: fin },
      },
      select: { total: true, periodStart: true },
    }),
    prisma.business.findUnique({
      where: { id: business.id },
      select: { weekStartDay: true },
    }),
  ]);

  const ingresos = ventas._sum.total ?? 0;

  const porMetodo = {
    efectivo: cobros.find((c) => c.method === "CASH")?._sum.amount ?? 0,
    tarjeta: cobros.find((c) => c.method === "CARD")?._sum.amount ?? 0,
    transferencia: cobros.find((c) => c.method === "TRANSFER")?._sum.amount ?? 0,
  };
  const recibido = porMetodo.efectivo + porMetodo.tarjeta + porMetodo.transferencia;
  const totalGastos = gastos.reduce((acc, g) => acc + g.amount, 0);
  const nomina = periodos.reduce((acc, p) => acc + p.total, 0);

  // Cuantas semanas del periodo no tienen nomina cerrada. Es lo que hace que
  // el numero sea honesto: sin esto, un periodo sin cerrar mostraria costo de
  // personal cero y una utilidad inflada.
  const corte = negocio?.weekStartDay ?? 1;
  const cerradas = new Set(periodos.map((p) => p.periodStart.toISOString().slice(0, 10)));
  let semanasSinCerrar = 0;
  const cursor = rangoSemana(inicio, corte).inicio;
  while (cursor <= fin) {
    if (!cerradas.has(cursor.toISOString().slice(0, 10))) semanasSinCerrar++;
    cursor.setDate(cursor.getDate() + 7);
  }

  // Por categoria, para saber en que se va el dinero.
  const porCategoria = new Map<string, number>();
  for (const g of gastos) {
    const nombre = g.category?.name ?? "Sin categoría";
    porCategoria.set(nombre, (porCategoria.get(nombre) ?? 0) + g.amount);
  }

  return {
    desde,
    hasta,
    ingresos,
    ventasCount: ventas._count,
    descuentos: ventas._sum.discount ?? 0,
    gastos: totalGastos,
    nomina,
    porMetodo,
    /// Dinero que ENTRO en el periodo. Difiere de `ingresos` cuando hay
    /// anticipos: se cobra un mes y el servicio se da otro.
    recibido,
    semanasSinCerrar,
    utilidad: ingresos - totalGastos - nomina,
    porCategoria: [...porCategoria.entries()]
      .map(([nombre, monto]) => ({ nombre, monto }))
      .sort((a, b) => b.monto - a.monto),
  };
}

/**
 * Anticipos recibidos cuyo servicio todavia no se da.
 *
 * Es dinero que YA esta en el salon pero que no es ingreso todavia: la venta
 * sigue abierta. Importa sobre todo el efectivo, porque esta fisicamente en
 * el cajon y al contar la caja parece sobrante si no se sabe de quien es.
 *
 * No se filtra por periodo a proposito: es un saldo de hoy, no un dato del
 * mes. Un anticipo de hace tres semanas sigue en la caja.
 */
export async function getAnticiposPendientes() {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);

  const negocio = await prisma.business.findUnique({
    where: { id: business.id },
    select: { weekStartDay: true },
  });
  const corte = negocio?.weekStartDay ?? 1;

  const abiertas = await prisma.sale.findMany({
    where: { businessId: business.id, status: "PENDING", active: true },
    include: {
      payments: { where: { active: true, status: "COMPLETED" } },
      appointment: true,
      client: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const detalle = abiertas.map((venta) => {
    const anticipado = venta.payments.reduce((acc, p) => acc + p.amount, 0);
    const efectivo = venta.payments
      .filter((p) => p.method === "CASH")
      .reduce((acc, p) => acc + p.amount, 0);

    // La semana a la que pertenece es la de la CITA, no la del cobro: es
    // cuando ese dinero se va a convertir en ingreso.
    const fechaCita = venta.appointment?.start ?? venta.createdAt;
    const { inicio, fin } = rangoSemana(new Date(fechaCita), corte);

    return {
      saleId: venta.id,
      folio: venta.folio,
      cliente: venta.appointment?.guestName || venta.client?.name || "Público general",
      anticipado,
      efectivo,
      metodos: [...new Set(venta.payments.map((p) => p.method))],
      recibidoEl: venta.createdAt.toISOString(),
      fechaCita: new Date(fechaCita).toISOString(),
      semanaInicio: inicio.toISOString(),
      semanaFin: fin.toISOString(),
      /// La cita ya paso y nadie la cobro: o no llegó, o falta cerrarla.
      vencida: new Date(fechaCita) < new Date(),
    };
  });

  return {
    total: detalle.reduce((acc, d) => acc + d.anticipado, 0),
    efectivo: detalle.reduce((acc, d) => acc + d.efectivo, 0),
    vencidos: detalle.filter((d) => d.vencida).length,
    detalle,
  };
}

/** Estado de cuenta de copropietarias y renta por silla en el periodo seleccionado. */
export async function getRepartoSocias(desde: string, hasta: string) {
  const business = await requireBusiness(["ADMIN"]);
  return calcularReparto(business.id, desde, hasta);
}
