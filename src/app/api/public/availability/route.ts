import { NextRequest, NextResponse } from "next/server";
import { getBusiness } from "@/lib/getBusiness";
import { getAvailableSlots } from "@/lib/publicBooking";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const business = await getBusiness();
    if (!business) {
      return NextResponse.json({ error: "Salón no encontrado" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date") || "";
    const duration = Number(searchParams.get("duration") || 30);
    const employeeId = searchParams.get("employeeId") || "ANY";

    const data = await getAvailableSlots(business.id, date, duration, employeeId);
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo consultar la disponibilidad" },
      { status: 400 }
    );
  }
}
