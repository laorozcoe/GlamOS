/**
 * Resuelve la URL del logo o ícono PWA de un salón.
 * Prioridad:
 *   1) URL externa HTTPS en Business.logoUrl (Cloudflare R2, Vercel Blob, Supabase Storage)
 *   2) Imagen optimizada en Business.logoUrl servida vía /api/public/logo?slug=... (con cache-bust)
 *   3) Respaldo estático clásico en public/<slug>/logo.png (solo salones con carpeta estática)
 *   4) Logo genérico GlamOS (/glamos-default-logo.svg) para cualquier salón nuevo sin logo propio
 */

export const DEFAULT_LOGO_SRC = "/glamos-default-logo.svg";

const STATIC_LOGO_SLUGS = new Set([
  "demo-glamos",
  "brillartebloom",
  "evorasalon",
]);

export interface LogoBusinessLike {
  slug?: string | null;
  logoUrl?: string | null;
}

function tinyVersionHash(str: string): string {
  let h = 5381;
  const step = Math.max(1, Math.floor(str.length / 64));
  for (let i = 0; i < str.length; i += step) {
    h = ((h << 5) + h) ^ str.charCodeAt(i);
  }
  return Math.abs(h).toString(36).slice(0, 8);
}

export function getBusinessLogoSrc(
  business: LogoBusinessLike | null | undefined,
  variant: "sidebar" | "login" = "sidebar"
): string {
  const slug = business?.slug || "demo-glamos";
  const raw = (business?.logoUrl || "").trim();

  if (raw.startsWith("https://") || raw.startsWith("http://") || raw.startsWith("/")) {
    return raw;
  }

  if (raw.startsWith("data:image/")) {
    const v = tinyVersionHash(raw);
    return `/api/public/logo?slug=${encodeURIComponent(slug)}&v=${v}`;
  }

  if (STATIC_LOGO_SLUGS.has(slug)) {
    return `/${slug}/${variant === "login" ? "logo2.png" : "logo.png"}`;
  }

  return DEFAULT_LOGO_SRC;
}

export function getBusinessIconSrc(
  business: LogoBusinessLike | null | undefined,
  fallbackFile: string
): string {
  const slug = business?.slug || "demo-glamos";
  const raw = (business?.logoUrl || "").trim();

  if (raw.startsWith("https://") || raw.startsWith("http://") || raw.startsWith("/")) {
    return raw;
  }

  if (raw.startsWith("data:image/")) {
    const v = tinyVersionHash(raw);
    return `/api/public/logo?slug=${encodeURIComponent(slug)}&v=${v}`;
  }

  if (STATIC_LOGO_SLUGS.has(slug)) {
    return `/${slug}/${fallbackFile}`;
  }

  // Para favicons / PWA (iOS y Android exigen PNG), usa los PNG genéricos de GlamOS
  return `/demo-glamos/${fallbackFile}`;
}
