"use server";
import prisma from "@/lib/prisma2";
import { requireBusiness } from "@/lib/session";
import { revalidatePath } from "next/cache";

export async function getEmployeesWithPermissions() {
  const business = await requireBusiness(["ADMIN"]);
  if (!business) throw new Error("No business found");

  const employees = await prisma.employee.findMany({
    where: {
      businessId: business.id,
      active: true,
      user: {
        active: true,
      },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          lastName: true,
          email: true,
          phone: true,
          active: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return employees;
}

export async function updateEmployeePermissions(
  employeeId: string,
  data: { canCreateAppointments?: boolean; canViewClientData?: boolean }
) {
  const business = await requireBusiness(["ADMIN"]);
  if (!business) throw new Error("No business found");

  // Lista blanca estricta: evita mass assignment de campos sensibles (role, baseSalary, commission).
  const safeData: { canCreateAppointments?: boolean; canViewClientData?: boolean } = {};
  if (typeof data?.canCreateAppointments === "boolean") {
    safeData.canCreateAppointments = data.canCreateAppointments;
  }
  if (typeof data?.canViewClientData === "boolean") {
    safeData.canViewClientData = data.canViewClientData;
  }
  if (Object.keys(safeData).length === 0) {
    throw new Error("No se especificaron permisos válidos.");
  }

  const { count } = await prisma.employee.updateMany({
    where: { id: employeeId, businessId: business.id },
    data: safeData,
  });
  if (count === 0) throw new Error("Empleado no encontrado en este salón.");

  revalidatePath("/permissions");
  return { success: true };
}
