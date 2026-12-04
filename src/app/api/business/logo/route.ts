import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma2";
import { requireSession } from "@/lib/session";
import { checkIsSuperAdmin } from "@/lib/superadmin";
import { processLogoInput } from "@/lib/businessLogoServer";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

async function resolveAuthorizedBusinessId(requestedBusinessId?: string | null) {
  const superCheck = await checkIsSuperAdmin();
  if (requestedBusinessId && superCheck.isSuperAdmin) {
    const biz = await prisma.business.findUnique({
      where: { id: requestedBusinessId },
      select: { id: true, slug: true },
    });
    if (!biz) throw new Error("Salón no encontrado.");
    return biz;
  }

  const session = await requireSession(["ADMIN"]);
  if (requestedBusinessId && requestedBusinessId !== session.business.id) {
    throw new Error("No tienes permiso para editar el logo de otro salón.");
  }
  return { id: session.business.id, slug: session.business.slug };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
    }

    const biz = await resolveAuthorizedBusinessId(body.businessId || null);

    const finalLogoUrl = await processLogoInput(biz.slug, {
      externalUrl: body.externalUrl,
      dataUrl: body.dataUrl,
    });

    await prisma.business.update({
      where: { id: biz.id },
      data: { logoUrl: finalLogoUrl },
    });

    revalidatePath("/");
    revalidatePath("/settings");
    revalidatePath("/superadmin");
    revalidatePath("/agendar");

    return NextResponse.json({
      ok: true,
      publicSrc: finalLogoUrl.startsWith("http")
        ? finalLogoUrl
        : `/api/public/logo?slug=${encodeURIComponent(biz.slug)}&v=${Date.now()}`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo guardar el logo." },
      { status: err?.name === "AuthorizationError" ? 401 : 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const biz = await resolveAuthorizedBusinessId(searchParams.get("businessId"));

    await prisma.business.update({
      where: { id: biz.id },
      data: { logoUrl: null },
    });

    revalidatePath("/");
    revalidatePath("/settings");
    revalidatePath("/superadmin");
    revalidatePath("/agendar");

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo restaurar el logo." },
      { status: err?.name === "AuthorizationError" ? 401 : 400 }
    );
  }
}
