import "server-only";

import prisma from "@/lib/prisma2";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";
import type { WhatsAppMode } from "@prisma/client";

const WA_SIMULATE = process.env.WA_SIMULATE === "true";
const META_GRAPH_VERSION = "v21.0";

export interface SendCloudMessageParams {
  businessId: string;
  toPhone: string;
  countryCode?: string | null;
  kind: "REMINDER_24H" | "RETOUCH" | "TICKET" | "TEST";
  clientId?: string | null;
  appointmentId?: string | null;
  /** Texto legible (se usa en ventana 24h / pruebas y como vista previa en bitácora). */
  textBody: string;
  /** Plantilla aprobada por Meta para envíos proactivos fuera de la ventana de 24h. */
  templateName?: string | null;
  templateLang?: string | null;
  templateParams?: string[];
}

export interface SendCloudResult {
  ok: boolean;
  simulated?: boolean;
  skipped?: boolean;
  messageId?: string | null;
  error?: string;
}

export function isGlamosCentralConfigured(): boolean {
  return (
    WA_SIMULATE ||
    Boolean(process.env.GLAMOS_WA_PHONE_NUMBER_ID && process.env.GLAMOS_WA_ACCESS_TOKEN)
  );
}

/**
 * Envía un mensaje vía Meta WhatsApp Cloud API según el modo configurado en el salón:
 * - ASSISTED: no envía por API (coexiste solo con enlaces wa.me).
 * - GLAMOS_MANAGED: usa las credenciales centrales de GlamOS (env vars).
 * - OWN_WABA: usa el Phone Number ID y Access Token propios del salón.
 */
export async function sendWhatsAppCloudMessage(
  params: SendCloudMessageParams
): Promise<SendCloudResult> {
  const business = await prisma.business.findUnique({
    where: { id: params.businessId, active: true },
    select: {
      id: true,
      name: true,
      countryCode: true,
      whatsappMode: true,
      waPhoneNumberId: true,
      waAccessToken: true,
    },
  });

  if (!business) {
    return { ok: false, error: "Salón no encontrado." };
  }

  if (business.whatsappMode === "ASSISTED") {
    return {
      ok: false,
      skipped: true,
      error: "El salón usa modo asistido (wa.me). Activa modo GlamOS o WABA propio en Configuración.",
    };
  }

  const normalizedPhone = normalizeWhatsAppPhone(
    params.toPhone,
    params.countryCode || business.countryCode || "MX"
  );
  if (!normalizedPhone || normalizedPhone.length < 10) {
    return { ok: false, error: "Número de WhatsApp inválido." };
  }

  // Respetar opt-out de la clienta en envíos automáticos (no aplica a mensaje de prueba)
  if (params.clientId && params.kind !== "TEST") {
    const client = await prisma.client.findFirst({
      where: { id: params.clientId, businessId: business.id },
      select: { whatsappOptIn: true },
    });
    if (client && client.whatsappOptIn === false) {
      return { ok: false, skipped: true, error: "Clienta dada de baja de avisos automáticos." };
    }
  }

  const mode: WhatsAppMode = business.whatsappMode;
  const preview = params.textBody.slice(0, 320);

  // Modo simulación para QA local / staging sin gastar conversaciones de Meta
  if (WA_SIMULATE) {
    const fakeId = `wamid.SIM_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await prisma.whatsAppLog.create({
      data: {
        businessId: business.id,
        clientId: params.clientId || null,
        appointmentId: params.appointmentId || null,
        phone: normalizedPhone,
        direction: "OUTBOUND",
        kind: params.kind,
        mode,
        status: "SIMULATED",
        providerMessageId: fakeId,
        bodyPreview: preview,
      },
    });
    return { ok: true, simulated: true, messageId: fakeId };
  }

  // Resolver credenciales en servidor (nunca desde el navegador)
  const phoneNumberId =
    mode === "OWN_WABA"
      ? business.waPhoneNumberId
      : process.env.GLAMOS_WA_PHONE_NUMBER_ID;
  const accessToken =
    mode === "OWN_WABA"
      ? business.waAccessToken
      : process.env.GLAMOS_WA_ACCESS_TOKEN;

  if (!phoneNumberId || !accessToken) {
    const errMsg =
      mode === "OWN_WABA"
        ? "Falta Phone Number ID o Access Token de tu cuenta WhatsApp Business en Configuración."
        : "El canal central de WhatsApp GlamOS aún no tiene credenciales configuradas en el servidor.";
    await prisma.whatsAppLog.create({
      data: {
        businessId: business.id,
        clientId: params.clientId || null,
        appointmentId: params.appointmentId || null,
        phone: normalizedPhone,
        direction: "OUTBOUND",
        kind: params.kind,
        mode,
        status: "FAILED",
        bodyPreview: preview,
        errorMessage: errMsg,
      },
    });
    return { ok: false, error: errMsg };
  }

  const useTemplate = Boolean(params.templateName);
  const payload = useTemplate
    ? {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedPhone,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: params.templateLang || "es_MX" },
          ...(params.templateParams && params.templateParams.length > 0
            ? {
                components: [
                  {
                    type: "body",
                    parameters: params.templateParams.map((text) => ({
                      type: "text",
                      text: String(text || "-").slice(0, 200),
                    })),
                  },
                ],
              }
            : {}),
        },
      }
    : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedPhone,
        type: "text",
        text: {
          preview_url: true,
          body: params.textBody.slice(0, 4000),
        },
      };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      }
    );

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const apiErr =
        data?.error?.message || `Meta Cloud API respondió HTTP ${res.status}`;
      await prisma.whatsAppLog.create({
        data: {
          businessId: business.id,
          clientId: params.clientId || null,
          appointmentId: params.appointmentId || null,
          phone: normalizedPhone,
          direction: "OUTBOUND",
          kind: params.kind,
          mode,
          status: "FAILED",
          bodyPreview: preview,
          errorMessage: apiErr.slice(0, 300),
        },
      });
      return { ok: false, error: apiErr };
    }

    const messageId = data?.messages?.[0]?.id || null;
    await prisma.whatsAppLog.create({
      data: {
        businessId: business.id,
        clientId: params.clientId || null,
        appointmentId: params.appointmentId || null,
        phone: normalizedPhone,
        direction: "OUTBOUND",
        kind: params.kind,
        mode,
        status: "SENT",
        providerMessageId: messageId,
        bodyPreview: preview,
      },
    });
    return { ok: true, messageId };
  } catch (err: any) {
    const errMsg = err?.message || "Error de red al contactar Meta Cloud API";
    await prisma.whatsAppLog.create({
      data: {
        businessId: business.id,
        clientId: params.clientId || null,
        appointmentId: params.appointmentId || null,
        phone: normalizedPhone,
        direction: "OUTBOUND",
        kind: params.kind,
        mode,
        status: "FAILED",
        bodyPreview: preview,
        errorMessage: errMsg.slice(0, 300),
      },
    });
    return { ok: false, error: errMsg };
  }
}
