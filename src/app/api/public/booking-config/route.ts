import { NextResponse } from "next/server";
import { getBusiness } from "@/lib/getBusiness";
import { getPublicBookingConfig } from "@/lib/publicBooking";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const business = await getBusiness();
    if (!business) {
      return NextResponse.json({ error: "Salón no encontrado" }, { status: 404 });
    }
    const config = await getPublicBookingConfig(business.id);
    if (!config) {
      return NextResponse.json({ error: "Salón no disponible" }, { status: 404 });
    }
    return NextResponse.json(config);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo cargar la configuración del salón" },
      { status: 500 }
    );
  }
}
