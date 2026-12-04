"use server";

import prisma from "@/lib/prisma2";
import { requireSession } from "@/lib/session";
import { createCashClose } from "@/lib/prisma";
import { avisarAAdmins } from "@/lib/avisos";
import { revalidatePath } from "next/cache";

export interface CashCloseHistoryRow {
  id: string;
  openingDate: string;
  closingDate: string;
  cashExpected: number;
  cashActual: number;
  difference: number;
  notes: string | null;
  closedByName: string;
}

export interface CashCloseHistoryData {
  isAdmin: boolean;
  rows: CashCloseHistoryRow[];
  summary: {
    totalCloses: number;
    withDifferenceCount: number;
    netDifference: number;
  };
}

const mxMoney = (n: number) =>
  `$${Math.abs(Number(n || 0)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export async function getCashCloseHistory(limit = 50): Promise<CashCloseHistoryData> {
  const { business, role, userId } = await requireSession(["ADMIN", "RECEPTION"]);
  const isAdmin = role === "ADMIN";

  const closes = await prisma.cashClose.findMany({
    where: {
      businessId: business.id,
      ...(isAdmin ? {} : { userId }),
    },
    orderBy: { closingDate: "desc" },
    take: isAdmin ? Math.min(100, Math.max(10, limit)) : 15,
  });

  const userIds = Array.from(new Set(closes.map((c) => c.userId).filter(Boolean)));
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, lastName: true },
      })
    : [];
  const nameByUserId = new Map(
    users.map((u) => [u.id, `${u.name} ${u.lastName || ""}`.trim()])
  );

  const rows: CashCloseHistoryRow[] = closes.map((c) => ({
    id: c.id,
    openingDate: c.openingDate.toISOString(),
    closingDate: c.closingDate.toISOString(),
    cashExpected: Number(c.cashExpected || 0),
    cashActual: Number(c.cashActual || 0),
    difference: Number(c.difference || 0),
    notes: c.notes ?? null,
    closedByName: nameByUserId.get(c.userId) || "Usuario",
  }));

  const withDifferenceCount = rows.filter((r) => Math.abs(r.difference) >= 0.01).length;
  const netDifference =
    Math.round(rows.reduce((acc, r) => acc + r.difference, 0) * 100) / 100;

  return {
    isAdmin,
    rows,
    summary: {
      totalCloses: rows.length,
      withDifferenceCount,
      netDifference,
    },
  };
}

export async function saveCashCloseAction(input: {
  cashActual: number;
  notes?: string;
}) {
  const { business, role, userId } = await requireSession(["ADMIN", "RECEPTION"]);
  const created = await createCashClose({
    cashActual: input.cashActual,
    notes: input.notes,
  });

  const diff = Number(created?.difference ?? 0);
  const expected = Number(created?.cashExpected ?? 0);
  const actual = Number(created?.cashActual ?? 0);
  const hasDiff = Math.abs(diff) >= 0.01;

  // Aviso automático al dueño si hubo faltante/sobrante o si cerró una recepcionista
  if (hasDiff || role === "RECEPTION") {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, lastName: true },
    });
    const who = user ? `${user.name} ${user.lastName || ""}`.trim() : "Personal";
    const noteSuffix = input.notes?.trim() ? ` · Nota: "${input.notes.trim().slice(0, 120)}"` : "";

    const title =
      diff < -0.009
        ? `Faltante de ${mxMoney(diff)} en Corte de Caja`
        : diff > 0.009
        ? `Sobrante de ${mxMoney(diff)} en Corte de Caja`
        : `Corte de Caja cerrado por ${who}`;

    const body = `${who} cerró caja. Esperado: ${mxMoney(expected)} · Contado: ${mxMoney(actual)}.${noteSuffix}`;

    await avisarAAdmins(business.id, {
      kind: hasDiff ? "ALERTA" : "SISTEMA",
      title,
      body,
      href: "/cashClose?tab=historial",
      sourceType: "CASH_CLOSE",
      sourceId: created.id,
    }).catch(() => {});
  }

  revalidatePath("/cashClose");
  return { ok: true, id: created.id, difference: diff };
}
