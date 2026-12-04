import "server-only";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma2";
import { AuthorizationError } from "@/lib/session";

function isEnvSuperAdmin(email?: string | null): boolean {
  if (!email) return false;
  const raw = process.env.SUPERADMIN_EMAILS || "";
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/** Verifica sin lanzar error si el usuario actual es SuperAdmin de la plataforma. */
export async function checkIsSuperAdmin(): Promise<{
  isSuperAdmin: boolean;
  userId: string | null;
  email: string | null;
}> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return { isSuperAdmin: false, userId: null, email: null };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, isSuperAdmin: true, active: true },
  });

  if (!user || !user.active) {
    return { isSuperAdmin: false, userId: null, email: null };
  }

  const ok = Boolean(user.isSuperAdmin) || isEnvSuperAdmin(user.email);
  return { isSuperAdmin: ok, userId: user.id, email: user.email };
}

/** Exige sesión activa de SuperAdmin; lanza AuthorizationError en caso contrario. */
export async function requireSuperAdmin() {
  const check = await checkIsSuperAdmin();
  if (!check.isSuperAdmin || !check.userId) {
    throw new AuthorizationError("Acceso exclusivo para SuperAdmin de GlamOS.");
  }
  return check;
}
