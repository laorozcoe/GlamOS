"use server";

import { requireSession } from "@/lib/session";
import {
  avisosDe,
  contarNoLeidos,
  crearAvisos,
  idsDelEquipo,
  marcarLeido,
  marcarTodoLeido,
} from "@/lib/avisos";
import { revalidatePath } from "next/cache";

/**
 * Puerta de entrada de la campana desde el navegador.
 *
 * Cada funcion saca el empleado de la SESION, nunca de un parametro: un Server
 * Action es un endpoint publico, asi que recibir `employeeId` de afuera seria
 * dejar que cualquiera lea la campana de quien quiera.
 */

export type AvisoEnPantalla = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  leido: boolean;
  createdAt: string;
};

function enriquecerHref(f: {
  href: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
  body?: string | null;
}): string | null {
  if (!f.href) return null;
  if (
    f.href === "/calendar" &&
    f.sourceId &&
    f.sourceType &&
    f.sourceType.startsWith("PUBLIC_BOOKING")
  ) {
    const dateMatch = f.body?.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const params = new URLSearchParams({ cita: f.sourceId });
    if (dateMatch?.[1]) params.set("fecha", dateMatch[1]);
    return `/calendar?${params.toString()}`;
  }
  return f.href;
}

export async function getAvisos(): Promise<{
  avisos: AvisoEnPantalla[];
  noLeidos: number;
}> {
  const { employeeId } = await requireSession();

  const [filas, noLeidos] = await Promise.all([
    avisosDe(employeeId),
    contarNoLeidos(employeeId),
  ]);

  return {
    noLeidos,
    avisos: filas.map((f) => ({
      id: f.id,
      kind: f.kind,
      title: f.title,
      body: f.body,
      href: enriquecerHref(f),
      leido: !!f.readAt,
      // Se serializa aqui: un Date cruza la frontera servidor-cliente, pero
      // llega como string a medias y cada componente lo re-parsea distinto.
      createdAt: f.createdAt.toISOString(),
    })),
  };
}

export async function marcarAvisoLeido(id: string) {
  const { employeeId } = await requireSession();
  await marcarLeido(employeeId, id);
}

export async function marcarTodosLeidos() {
  const { employeeId } = await requireSession();
  await marcarTodoLeido(employeeId);
}

/**
 * El aviso del dueño a todo el equipo (punto 10 de la lista).
 *
 * Solo ADMIN: si lo pudiera mandar cualquiera, la campana deja de ser una
 * fuente confiable y se vuelve un chat.
 */
export async function avisarAlEquipo(titulo: string, mensaje?: string) {
  const { business } = await requireSession(["ADMIN"]);

  const title = titulo.trim();
  if (!title) throw new Error("El aviso necesita un título.");
  if (title.length > 120) throw new Error("El título no puede pasar de 120 caracteres.");

  const groupId = await crearAvisos(business.id, await idsDelEquipo(business.id), {
    kind: "AVISO",
    title,
    body: mensaje?.trim() || null,
  });

  revalidatePath("/");
  return groupId;
}

/** Todo el historial de la persona, para la pantalla completa. */
export async function getHistorialAvisos(): Promise<AvisoEnPantalla[]> {
  const { employeeId } = await requireSession();
  const filas = await avisosDe(employeeId, 200);
  return filas.map((f) => ({
    id: f.id,
    kind: f.kind,
    title: f.title,
    body: f.body,
    href: enriquecerHref(f),
    leido: !!f.readAt,
    createdAt: f.createdAt.toISOString(),
  }));
}

/** Si esta persona puede escribirle al equipo. La pantalla lo usa para decidir
 *  si muestra el boton; el permiso de verdad lo aplica `avisarAlEquipo`. */
export async function puedeAvisarAlEquipo(): Promise<boolean> {
  const { role } = await requireSession();
  return role === "ADMIN";
}
