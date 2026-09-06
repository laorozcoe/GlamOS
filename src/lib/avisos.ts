import "server-only";

import prisma from "@/lib/prisma2";
import type { NotificationKind } from "@prisma/client";

/**
 * La campana de avisos.
 *
 * Un aviso es UN RENGLON POR PERSONA. Cuando el dueño le escribe a todo el
 * equipo se crean diez renglones, no uno con diez lectores. Es lo que hace que
 * "no leidos" sea un count y "marcar leido" sea un update de una fila, sin
 * tabla de lecturas de por medio. Diez empleadas, no diez mil: la duplicacion
 * no cuesta nada y la simplicidad se nota en cada consulta.
 *
 * Nada de aqui es un Server Action. Este archivo se importa desde actions.ts,
 * que es quien valida la sesion. Si fuera "use server", cada funcion seria un
 * endpoint publico y `crearAvisos` dejaria que cualquiera le escriba a la
 * campana de cualquier salon.
 */

export type NuevoAviso = {
  kind?: NotificationKind;
  title: string;
  body?: string | null;
  /** Relativa ("/payroll"), nunca absoluta: cada salon vive en su dominio. */
  href?: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
};

/** Cuantos avisos sin leer tiene esta persona. Es lo unico que pinta el punto. */
export async function contarNoLeidos(employeeId: string): Promise<number> {
  return prisma.notification.count({
    where: { employeeId, readAt: null },
  });
}

/**
 * Los avisos de esta persona, los mas nuevos primero.
 *
 * `limite` existe porque la campana muestra una lista corta, no un historial:
 * pedir todo desde el primer dia solo sirve para hacer lenta la unica consulta
 * que corre en cada carga de pantalla.
 */
export async function avisosDe(employeeId: string, limite = 20) {
  return prisma.notification.findMany({
    where: { employeeId },
    orderBy: { createdAt: "desc" },
    take: limite,
  });
}

/**
 * Marca uno como leido.
 *
 * Filtra tambien por `employeeId` y no solo por `id`: el id viaja desde el
 * navegador, asi que sin ese filtro cualquiera podria marcar como leidos los
 * avisos de otra persona pasando ids ajenos.
 */
export async function marcarLeido(employeeId: string, id: string) {
  await prisma.notification.updateMany({
    where: { id, employeeId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function marcarTodoLeido(employeeId: string) {
  await prisma.notification.updateMany({
    where: { employeeId, readAt: null },
    data: { readAt: new Date() },
  });
}

/**
 * Crea el mismo aviso para varias personas.
 *
 * Devuelve el `groupId` que las une, para poder borrar despues el aviso
 * completo sin ir renglon por renglon.
 */
export async function crearAvisos(
  businessId: string,
  employeeIds: string[],
  aviso: NuevoAviso
): Promise<string | null> {
  const destinatarios = [...new Set(employeeIds)].filter(Boolean);
  if (destinatarios.length === 0) return null;

  const groupId = crypto.randomUUID();

  await prisma.notification.createMany({
    data: destinatarios.map((employeeId) => ({
      businessId,
      employeeId,
      kind: aviso.kind ?? "AVISO",
      title: aviso.title,
      body: aviso.body ?? null,
      href: aviso.href ?? null,
      sourceType: aviso.sourceType ?? null,
      sourceId: aviso.sourceId ?? null,
      groupId,
    })),
  });

  return groupId;
}

/** Los ids de empleado de quienes pueden resolver cosas en este salon. */
export async function idsDeAdmins(businessId: string): Promise<string[]> {
  const filas = await prisma.employee.findMany({
    where: { businessId, active: true, role: { in: ["ADMIN", "RECEPTION"] } },
    select: { id: true },
  });
  return filas.map((f) => f.id);
}

/** Los ids de todo el personal activo del salon. */
export async function idsDelEquipo(businessId: string): Promise<string[]> {
  const filas = await prisma.employee.findMany({
    where: { businessId, active: true },
    select: { id: true },
  });
  return filas.map((f) => f.id);
}

/**
 * Avisa a quien puede resolverlo, una sola vez por evento.
 *
 * Sin la comprobacion de `sourceId`, guardar dos veces la misma solicitud
 * llenaria la campana de copias del mismo aviso. Es el mismo problema del
 * doble clic que ya nos mordio al agendar, solo que aqui no se nota hasta que
 * la campana trae seis renglones identicos.
 */
export async function avisarAAdmins(
  businessId: string,
  aviso: NuevoAviso
): Promise<string | null> {
  if (aviso.sourceType && aviso.sourceId) {
    const yaExiste = await prisma.notification.findFirst({
      where: {
        businessId,
        sourceType: aviso.sourceType,
        sourceId: aviso.sourceId,
      },
      select: { id: true },
    });
    if (yaExiste) return null;
  }

  return crearAvisos(businessId, await idsDeAdmins(businessId), aviso);
}
