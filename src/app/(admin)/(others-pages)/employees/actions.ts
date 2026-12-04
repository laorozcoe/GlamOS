"use server";

import prisma from "@/lib/prisma2";
import { requireBusiness } from "@/lib/session";
import { normalizarHorario } from "@/lib/horario";
import { hashPassword } from "@/lib/hashPassword";
import { revalidatePath } from "next/cache";

/**
 * "Empleado" en esta pantalla = la MEMBRESIA de una persona en este salón
 * (una fila de Employee), no su identidad global.
 *
 * La identidad (User) es única por correo en todo el sistema y se comparte
 * entre salones. El rol, el sueldo, la comisión y el horario son de la
 * membresía, así que la misma persona puede ganar distinto en cada salón sin
 * que se toquen los historiales.
 *
 * Hacia la UI se devuelve la forma de siempre -un usuario con `.role` y
 * `.employee`- para no obligar a reescribir la pantalla.
 */
function toUserShape(membership: any) {
  const { user, ...employee } = membership;
  return {
    ...user,
    employeeId: employee.id,
    role: employee.role,
    phone: employee.phone ?? user.phone,
    /// Entra a nómina. Es lo que decide si se le ven sueldo y comisiones.
    inPayroll: employee.inPayroll,
    /// Aparece en la agenda. Antes los dos eran el mismo campo.
    bookable: employee.bookable,
    /// Esquema económico en este salón (EMPLOYEE | CHAIR_RENTAL | PARTNER)
    compensationType: employee.compensationType ?? "EMPLOYEE",
    partnerShare: employee.partnerShare ?? null,
    chairRentAmount: employee.chairRentAmount ?? 0,
    chairRentPeriod: employee.chairRentPeriod ?? "WEEKLY",
    chairRentPercent: employee.chairRentPercent ?? 0,
    workSchedule: employee.workSchedule ?? null,
    // `employee` presente = tiene nómina (mantenemos compatibilidad con el UI previo).
    employee: employee.inPayroll ? employee : null,
    membership: employee,
  };
}

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  lastName: true,
  username: true,
  email: true,
  phone: true,
  active: true,
  image: true,
  createdAt: true,
  updatedAt: true,
} as const;

const ALLOWED_ROLES = new Set(["ADMIN", "RECEPTION", "EMPLOYEE"] as const);
type ValidRole = "ADMIN" | "RECEPTION" | "EMPLOYEE";

const ALLOWED_COMP_TYPES = new Set(["EMPLOYEE", "CHAIR_RENTAL", "PARTNER"] as const);
type ValidCompType = "EMPLOYEE" | "CHAIR_RENTAL" | "PARTNER";

const ALLOWED_RENT_PERIODS = new Set(["WEEKLY", "BIWEEKLY", "MONTHLY"] as const);
type ValidRentPeriod = "WEEKLY" | "BIWEEKLY" | "MONTHLY";

function sanitizeRole(role: unknown): ValidRole {
  return typeof role === "string" && ALLOWED_ROLES.has(role as ValidRole)
    ? (role as ValidRole)
    : "RECEPTION";
}

function sanitizeCompType(val: unknown): ValidCompType {
  return typeof val === "string" && ALLOWED_COMP_TYPES.has(val as ValidCompType)
    ? (val as ValidCompType)
    : "EMPLOYEE";
}

function sanitizeRentPeriod(val: unknown): ValidRentPeriod {
  return typeof val === "string" && ALLOWED_RENT_PERIODS.has(val as ValidRentPeriod)
    ? (val as ValidRentPeriod)
    : "WEEKLY";
}

function sanitizePartnerShare(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(100, Math.round(n * 100) / 100);
}

export async function getEmployees() {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);

  const memberships = await prisma.employee.findMany({
    where: {
      businessId: business.id,
      user: { active: true },
    },
    include: { user: { select: SAFE_USER_SELECT } },
    orderBy: { createdAt: "desc" },
  });

  return memberships.map(toUserShape);
}

export async function createEmployee(data: any) {
  const business = await requireBusiness(["ADMIN"]);

  const {
    name, lastName, username, email, password, role, commission, baseSalary, phone, hasPayroll, bookable,
    workSchedule, compensationType, partnerShare, chairRentAmount, chairRentPeriod, chairRentPercent,
  } = data;

  // ¿La persona ya existe en el sistema? Puede venir de otro salón: en ese
  // caso se reutiliza su identidad y solo se le agrega la membresía.
  let user = email
    ? await prisma.user.findUnique({ where: { email }, select: SAFE_USER_SELECT })
    : null;

  if (!user) {
    const hashed = await hashPassword(password);
    const generatedUsername =
      username || `${name.toLowerCase().replace(/\s/g, "")}${Math.floor(Math.random() * 100)}`;

    user = await prisma.user.create({
      data: {
        name,
        lastName,
        username: generatedUsername.toLowerCase(),
        email,
        password: hashed,
        phone,
      },
      select: SAFE_USER_SELECT,
    });

    // Better Auth necesita un Account para el inicio de sesión por credenciales
    await prisma.account.create({
      data: {
        id: crypto.randomUUID(),
        accountId: email || user.username,
        providerId: "credential",
        userId: user.id,
        password: hashed,
      },
    });
  }
  // Si el usuario ya existía NO se toca su contraseña: agregar a alguien a tu
  // salón no puede cambiarle la credencial con la que entra a otro.

  const compType = sanitizeCompType(compensationType);
  const perfil = {
    phone,
    commission: compType === "EMPLOYEE" ? (Number(commission) || 0) : 0,
    baseSalary: compType === "EMPLOYEE" ? (Number(baseSalary) || 0) : 0,
    // Se normaliza en el servidor: el formulario es un endpoint publico y en
    // estas columnas ya habia quedado basura como "0", que la pantalla de
    // asistencia mostraba como "0 a. m.".
    workSchedule: normalizarHorario(workSchedule),
    role: sanitizeRole(role),
    inPayroll: compType === "EMPLOYEE" ? !!hasPayroll : false,
    bookable: !!bookable,
    compensationType: compType,
    partnerShare: compType === "PARTNER" ? sanitizePartnerShare(partnerShare) : null,
    chairRentAmount: compType === "CHAIR_RENTAL" ? Math.max(0, Number(chairRentAmount) || 0) : 0,
    chairRentPeriod: compType === "CHAIR_RENTAL" ? sanitizeRentPeriod(chairRentPeriod) : "WEEKLY",
    chairRentPercent: compType === "CHAIR_RENTAL" ? Math.min(100, Math.max(0, Number(chairRentPercent) || 0)) : 0,
    active: true,
  };

  await prisma.employee.upsert({
    where: { businessId_userId: { businessId: business.id, userId: user.id } },
    create: { businessId: business.id, userId: user.id, ...perfil },
    update: perfil,
  });

  revalidatePath("/employees");
  revalidatePath("/dinero");
  return user;
}

export async function updateEmployee(userId: string, data: any) {
  const business = await requireBusiness(["ADMIN"]);

  // La membresía en ESTE salón es la autorización: sin ella no se puede tocar
  // a esa persona, aunque exista en el sistema.
  const membership = await prisma.employee.findUnique({
    where: { businessId_userId: { businessId: business.id, userId } },
    select: {
      id: true,
      user: { select: { email: true } },
    },
  });
  if (!membership) throw new Error("Esa persona no pertenece a este salón");

  const {
    name, lastName, email, phone, role, commission, baseSalary, password, hasPayroll, bookable,
    workSchedule, compensationType, partnerShare, chairRentAmount, chairRentPeriod, chairRentPercent,
  } = data;

  const wantsPasswordChange = Boolean(password && String(password).trim() !== "");
  const normalizedEmail = typeof email === "string" ? email.trim() : membership.user.email;
  const wantsEmailChange = normalizedEmail !== (membership.user.email ?? "");

  // Blindaje cross-tenant: si esta persona también pertenece a OTRO salón,
  // este salón NO puede cambiar su contraseña ni su correo global (evita
  // secuestro de cuentas entre negocios).
  const otherSalonMemberships = await prisma.employee.count({
    where: {
      userId,
      businessId: { not: business.id },
      active: true,
    },
  });

  if (otherSalonMemberships > 0 && (wantsPasswordChange || wantsEmailChange)) {
    throw new Error(
      "Esta persona también pertenece a otro salón. Por seguridad no se puede cambiar su correo o contraseña global desde aquí."
    );
  }

  if (wantsPasswordChange) {
    const hashed = await hashPassword(password);

    await prisma.user.update({ where: { id: userId }, data: { password: hashed } });
    await prisma.account.updateMany({
      where: { userId, providerId: "credential" },
      data: { password: hashed },
    });
  }

  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        name,
        lastName,
        ...(otherSalonMemberships === 0 ? { email: normalizedEmail || null } : {}),
        phone,
      },
    });
    if (otherSalonMemberships === 0 && wantsEmailChange && normalizedEmail) {
      await prisma.account.updateMany({
        where: { userId, providerId: "credential" },
        data: { accountId: normalizedEmail },
      });
    }
  } catch (e: any) {
    // El correo es único en todo el sistema: es la credencial de acceso.
    if (e?.code === "P2002") {
      throw new Error("Ese correo ya lo usa otra persona en el sistema");
    }
    throw e;
  }

  const compType = sanitizeCompType(compensationType);
  await prisma.employee.update({
    where: { id: membership.id },
    data: {
      role: sanitizeRole(role),
      phone,
      commission: compType === "EMPLOYEE" ? (Number(commission) || 0) : 0,
      baseSalary: compType === "EMPLOYEE" ? (Number(baseSalary) || 0) : 0,
      workSchedule: normalizarHorario(workSchedule),
      inPayroll: compType === "EMPLOYEE" ? !!hasPayroll : false,
      bookable: !!bookable,
      compensationType: compType,
      partnerShare: compType === "PARTNER" ? sanitizePartnerShare(partnerShare) : null,
      chairRentAmount: compType === "CHAIR_RENTAL" ? Math.max(0, Number(chairRentAmount) || 0) : 0,
      chairRentPeriod: compType === "CHAIR_RENTAL" ? sanitizeRentPeriod(chairRentPeriod) : "WEEKLY",
      chairRentPercent: compType === "CHAIR_RENTAL" ? Math.min(100, Math.max(0, Number(chairRentPercent) || 0)) : 0,
      active: true,
    },
  });

  revalidatePath("/employees");
  revalidatePath("/dinero");
  return { id: userId };
}

export async function deleteEmployee(userId: string) {
  const business = await requireBusiness(["ADMIN"]);

  // Se da de baja SOLO la membresía en este salón. La identidad global y las
  // membresías en otros salones no se tocan: dar de baja a alguien aquí no
  // puede sacarlo del salón de al lado.
  await prisma.employee.updateMany({
    where: { businessId: business.id, userId },
    data: { active: false },
  });

  revalidatePath("/employees");
}
