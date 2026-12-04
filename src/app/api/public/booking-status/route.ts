import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma2";
import { getBusiness } from "@/lib/getBusiness";
import { confirmPublicBookingPayment } from "@/lib/publicBooking";

export const dynamic = "force-dynamic";

const SIMULATE = process.env.MP_SIMULATE === "true";

export async function GET(req: NextRequest) {
  try {
    const business = await getBusiness();
    if (!business) {
      return NextResponse.json({ error: "Salón no encontrado" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const citaId = searchParams.get("cita") || "";
    const sim = searchParams.get("sim") === "1";
    if (!citaId) {
      return NextResponse.json({ error: "Cita requerida" }, { status: 400 });
    }

    let appt = await prisma.appointment.findFirst({
      where: { id: citaId, businessId: business.id, active: true, source: "PUBLIC_WEB" },
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        start: true,
        totalAmount: true,
        depositAmount: true,
        guestName: true,
        employee: { select: { user: { select: { name: true, lastName: true } } } },
        services: { select: { service: { select: { name: true } } } },
      },
    });

    if (!appt) {
      return NextResponse.json({ error: "Cita no encontrada" }, { status: 404 });
    }

    // En modo simulación local, confirmar al regresar del checkout simulado
    if (SIMULATE && sim && appt.paymentStatus === "UNPAID" && appt.depositAmount > 0) {
      await confirmPublicBookingPayment({
        businessId: business.id,
        appointmentId: appt.id,
        mpPaymentId: `SIM_BOOK_${appt.id.slice(0, 8)}`,
        paidAmount: appt.depositAmount,
      });
      appt = await prisma.appointment.findFirst({
        where: { id: citaId, businessId: business.id },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          start: true,
          totalAmount: true,
          depositAmount: true,
          guestName: true,
          employee: { select: { user: { select: { name: true, lastName: true } } } },
          services: { select: { service: { select: { name: true } } } },
        },
      });
    }

    if (!appt) {
      return NextResponse.json({ error: "Cita no encontrada" }, { status: 404 });
    }

    const date = appt.start.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
    const time = appt.start.toLocaleTimeString("en-GB", {
      timeZone: "America/Mexico_City",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    return NextResponse.json({
      id: appt.id,
      status: appt.status,
      paymentStatus: appt.paymentStatus,
      date,
      time,
      totalAmount: appt.totalAmount,
      depositAmount: appt.depositAmount,
      clientName: appt.guestName || "Clienta",
      employeeName: `${appt.employee.user.name} ${appt.employee.user.lastName || ""}`.trim(),
      services: appt.services.map((s) => s.service?.name || "Servicio").join(" + "),
      businessName: business.name,
      businessPhone: business.phone,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo consultar el estado de la cita" },
      { status: 500 }
    );
  }
}
