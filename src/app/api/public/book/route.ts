import { NextRequest, NextResponse } from "next/server";
import { getBusiness } from "@/lib/getBusiness";
import { createPublicBooking } from "@/lib/publicBooking";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const business = await getBusiness();
    if (!business) {
      return NextResponse.json({ error: "Salón no encontrado" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const reqUrl = new URL(req.url);
    const proto = (req.headers.get("x-forwarded-proto") || reqUrl.protocol.replace(":", "") || "https").split(",")[0].trim();
    const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || reqUrl.host).split(",")[0].trim();
    const origin = `${proto}://${host}`;
    const result = await createPublicBooking({
      businessId: business.id,
      origin,
      serviceIds: Array.isArray(body.serviceIds) ? body.serviceIds : [],
      employeeId: body.employeeId || null,
      date: String(body.date || ""),
      time: String(body.time || ""),
      clientName: String(body.clientName || ""),
      clientPhone: String(body.clientPhone || ""),
      notes: body.notes ? String(body.notes) : null,
      choice: body.choice === "DEPOSIT" ? "DEPOSIT" : "REQUEST",
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("[/api/public/book] error:", err);
    const rawMsg = typeof err?.message === "string" ? err.message : "";
    const isInternal =
      !rawMsg ||
      rawMsg.includes("Invalid `prisma.") ||
      rawMsg.includes("Unknown argument") ||
      rawMsg.includes("PrismaClient");
    return NextResponse.json(
      {
        error: isInternal
          ? "No pudimos registrar tu cita en este momento. Intenta de nuevo en unos segundos."
          : rawMsg,
      },
      { status: isInternal ? 500 : 400 }
    );
  }
}
