import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma2";
import { getBusiness } from "@/lib/getBusiness";
import { DEFAULT_LOGO_SRC, getBusinessLogoSrc } from "@/lib/businessLogo";

export const dynamic = "force-dynamic";

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slugParam = (searchParams.get("slug") || "").trim().toLowerCase();

  const business = slugParam
    ? await prisma.business.findUnique({
        where: { slug: slugParam },
        select: { slug: true, logoUrl: true },
      })
    : await getBusiness().then((b) =>
        b ? { slug: b.slug, logoUrl: (b as any).logoUrl ?? null } : null
      );

  if (!business) {
    return NextResponse.redirect(new URL(DEFAULT_LOGO_SRC, req.url));
  }

  const raw = (business.logoUrl || "").trim();

  if (raw.startsWith("https://") || raw.startsWith("http://")) {
    return NextResponse.redirect(raw, 302);
  }

  const match = raw.match(DATA_URL_RE);
  if (match) {
    const contentType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  }

  // Respaldo al archivo estático clásico del salón o al logo genérico de GlamOS
  const fallback = getBusinessLogoSrc({ slug: business.slug, logoUrl: null }, "sidebar");
  return NextResponse.redirect(new URL(fallback, req.url));
}
