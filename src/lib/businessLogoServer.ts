/**
 * Validación y almacenamiento de logos de salón en servidor.
 * - Acepta una URL externa HTTPS (Cloudflare R2, Vercel Blob, Supabase Storage, etc.)
 * - O un data URL PNG/JPG/WebP optimizado (<= 450 KB).
 *   Si BLOB_READ_WRITE_TOKEN está configurado, lo sube automáticamente a Vercel Blob CDN;
 *   de lo contrario, almacena el data URL compacto directo en Business.logoUrl (cero configuración).
 */

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_BYTES = 450 * 1024;

async function uploadToVercelBlobIfConfigured(
  slug: string,
  contentType: string,
  buffer: Buffer
): Promise<string | null> {
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobToken) return null;

  const ext =
    contentType === "image/webp"
      ? "webp"
      : contentType === "image/jpeg"
      ? "jpg"
      : "png";
  const pathname = `logos/${slug}-${Date.now()}.${ext}`;

  try {
    const res = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${blobToken}`,
        "Content-Type": contentType,
        "x-api-version": "7",
        "x-content-type": contentType,
      },
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return typeof data?.url === "string" ? data.url : null;
  } catch {
    return null;
  }
}

export async function processLogoInput(
  slug: string,
  input: { externalUrl?: string | null; dataUrl?: string | null }
): Promise<string> {
  const extUrl = typeof input.externalUrl === "string" ? input.externalUrl.trim() : "";
  const dataUrl = typeof input.dataUrl === "string" ? input.dataUrl.trim() : "";

  if (extUrl) {
    let parsed: URL;
    try {
      parsed = new URL(extUrl);
    } catch {
      throw new Error("URL de logo inválida.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("La URL debe empezar con https://.");
    }
    return extUrl.slice(0, 600);
  }

  if (dataUrl) {
    if (dataUrl.startsWith("https://") || dataUrl.startsWith("http://")) {
      return processLogoInput(slug, { externalUrl: dataUrl });
    }
    const match = dataUrl.match(DATA_URL_RE);
    if (!match) {
      throw new Error("Formato no válido. Usa PNG, JPG o WebP.");
    }
    const contentType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.byteLength > MAX_BYTES) {
      throw new Error("La imagen supera el límite permitido (450 KB).");
    }
    const blobUrl = await uploadToVercelBlobIfConfigured(slug, contentType, buffer);
    return blobUrl || dataUrl;
  }

  throw new Error("Selecciona una imagen o pega una URL de logo.");
}
