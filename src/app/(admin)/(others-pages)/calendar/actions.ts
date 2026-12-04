"use server";
import prisma from "@/lib/prisma2";
import { requireBusiness, requireSession } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { avisarAAdmins } from "@/lib/avisos";

export async function requestAppointmentModification(payload: any) {
  const ctx = await requireSession();
  const { business, employeeId: sessionEmployeeId, role } = ctx;

  const { appointmentId, serviceId, action, appointmentServiceId } = payload ?? {};

  if (!appointmentId || (action !== "ADD" && action !== "REMOVE")) {
    throw new Error("Solicitud inválida.");
  }

  // Verificar que la cita pertenezca a este salón (y a la empleada si es EMPLOYEE).
  const appointment = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      businessId: business.id,
      active: true,
      ...(role === "EMPLOYEE" ? { employeeId: sessionEmployeeId } : {}),
    },
    select: { id: true },
  });
  if (!appointment) {
    throw new Error("La cita no existe o no tienes permiso sobre ella.");
  }

  if (serviceId) {
    const svc = await prisma.service.findFirst({
      where: { id: serviceId, businessId: business.id },
      select: { id: true },
    });
    if (!svc) throw new Error("Servicio no pertenece a este salón.");
  }

  if (action === "REMOVE" && appointmentServiceId) {
    const apptSvc = await prisma.appointmentService.findFirst({
      where: { id: appointmentServiceId, appointmentId: appointment.id },
      select: { id: true },
    });
    if (!apptSvc) throw new Error("El servicio indicado no pertenece a esta cita.");
  }

  // El solicitante siempre sale de la sesión (no se confía en employeeRequesterId del cliente).
  const requesterId = sessionEmployeeId;

  const request = await prisma.appointmentServiceRequest.create({
    data: {
      appointmentId: appointment.id,
      serviceId: serviceId || null,
      appointmentServiceId: appointmentServiceId || null,
      employeeRequesterId: requesterId,
      action,
      status: "PENDING",
    },
  });

  // Primer productor real de la campana: una solicitud que nadie ve no se
  // resuelve. `sourceId` evita que dos guardados seguidos dejen dos avisos
  // identicos; si esto falla, la solicitud ya quedo guardada y no tiene por
  // que caerse la pantalla por un aviso.
  try {
    const quien = await prisma.employee.findUnique({
      where: { id: requesterId },
      select: { user: { select: { name: true, lastName: true } } },
    });
    const nombre = [quien?.user?.name, quien?.user?.lastName].filter(Boolean).join(" ").trim();

    await avisarAAdmins(business.id, {
      kind: "SOLICITUD",
      title:
        action === "REMOVE"
          ? `${nombre || "Una empleada"} quiere quitar un servicio de una cita`
          : `${nombre || "Una empleada"} quiere agregar un servicio a una cita`,
      body: "Ábrela en la agenda para aprobarla o rechazarla.",
      href: "/calendar",
      sourceType: "AppointmentServiceRequest",
      sourceId: request.id,
    });
  } catch (e) {
    console.error("No se pudo crear el aviso de la solicitud:", e);
  }

  revalidatePath("/calendar");
  return request;
}

export async function getPendingRequests(appointmentId?: string) {
  const { business, role, employeeId } = await requireSession();

  const filter: any = {
    status: "PENDING",
    appointment: {
      businessId: business.id,
      ...(role === "EMPLOYEE" ? { employeeId } : {}),
    },
  };
  if (appointmentId) filter.appointmentId = appointmentId;

  const requests = await prisma.appointmentServiceRequest.findMany({
    where: filter,
    include: {
      service: true,
      appointment: true,
      employee: {
        include: {
          user: {
            select: { id: true, name: true, lastName: true, email: true },
          },
        },
      },
    },
  });

  return requests;
}

export async function resolveModificationRequest(requestId: string, approved: boolean, price?: number) {
  const business = await requireBusiness(["ADMIN", "RECEPTION"]);
  if (!business) throw new Error("No business found");

  const request = await prisma.appointmentServiceRequest.findFirst({
    where: {
      id: requestId,
      appointment: { businessId: business.id },
    },
    include: { appointment: true, service: true },
  });

  if (!request) throw new Error("Solicitud no encontrada en este salón");

  if (!approved) {
    await prisma.appointmentServiceRequest.update({
      where: { id: request.id },
      data: { status: "REJECTED" },
    });
    revalidatePath("/calendar");
    return;
  }

  // Si fue aprobado
  if (request.action === "ADD") {
    const addedPrice = price ?? request.service?.price ?? 0;
    await prisma.appointmentService.create({
      data: {
        appointmentId: request.appointmentId,
        serviceId: request.serviceId,
        price: addedPrice,
      }
    });

    // Sumar el precio al totalAmount del appointment
    await prisma.appointment.update({
      where: { id: request.appointmentId, businessId: business.id },
      data: {
        totalAmount: request.appointment.totalAmount + addedPrice
      }
    });
  } else if (request.action === "REMOVE" && request.appointmentServiceId) {
    const apptService = await prisma.appointmentService.findFirst({
       where: { id: request.appointmentServiceId, appointmentId: request.appointmentId }
    });
    
    if (apptService) {
       await prisma.appointment.update({
        where: { id: request.appointmentId, businessId: business.id },
        data: { totalAmount: Math.max(0, request.appointment.totalAmount - apptService.price) }
      });
      await prisma.appointmentService.delete({
        where: { id: apptService.id }
      });
    }
  }

  await prisma.appointmentServiceRequest.update({
    where: { id: request.id },
    data: { status: "APPROVED" },
  });

  revalidatePath("/calendar");
}

/** Confirma o rechaza una cita (en especial solicitudes web pendientes). */
export async function updateAppointmentStatusAction(
  appointmentId: string,
  status: "CONFIRMED" | "CANCELLED"
) {
  const { business, role, employeeId } = await requireSession();
  const appt = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      businessId: business.id,
      active: true,
      ...(role === "EMPLOYEE" ? { employeeId } : {}),
    },
    select: { id: true, status: true },
  });
  if (!appt) {
    throw new Error("Cita no encontrada o sin permiso.");
  }

  if (status === "CANCELLED") {
    await prisma.appointment.update({
      where: { id: appt.id },
      data: {
        status: "CANCELLED",
        active: false,
        holdExpiresAt: null,
      },
    });
  } else {
    await prisma.appointment.update({
      where: { id: appt.id },
      data: {
        status: "CONFIRMED",
        holdExpiresAt: null,
      },
    });
  }

  revalidatePath("/calendar");
  return { ok: true, status };
}

/** Obtiene la fecha (YYYY-MM-DD en MX) de una cita para saltar directo a su día desde una notificación. */
export async function getAppointmentDateById(appointmentId: string): Promise<string | null> {
  const { business, role, employeeId } = await requireSession();
  const appt = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      businessId: business.id,
      active: true,
      ...(role === "EMPLOYEE" ? { employeeId } : {}),
    },
    select: { start: true },
  });
  if (!appt) return null;
  return appt.start.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}
