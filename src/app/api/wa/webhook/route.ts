import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import prisma from "@/lib/prisma2";
import { avisarAAdmins } from "@/lib/avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyMetaSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const provided = signatureHeader.slice("sha256=".length);
  const computed = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(provided));
  } catch {
    return false;
  }
}

/** Handshake de verificación de Meta WhatsApp Cloud API */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !token || !challenge) {
    return NextResponse.json({ error: "Parámetros de verificación inválidos" }, { status: 400 });
  }

  const centralToken = process.env.GLAMOS_WA_VERIFY_TOKEN;
  let matched = Boolean(centralToken && token === centralToken);

  if (!matched) {
    const biz = await prisma.business.findFirst({
      where: { waWebhookVerifyToken: token, active: true },
      select: { id: true },
    });
    matched = Boolean(biz);
  }

  if (!matched) {
    return NextResponse.json({ error: "Verify token inválido" }, { status: 403 });
  }

  return new NextResponse(challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}

/** Recepción de respuestas de clientas: confirmar cita, reagendar o darse de baja (opt-out). */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const appSecret = process.env.GLAMOS_WA_APP_SECRET;
  if (appSecret) {
    const sig = req.headers.get("x-hub-signature-256");
    if (!verifyMetaSignature(rawBody, sig, appSecret)) {
      return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
    }
  }

  let body: any = null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ received: true });
  }

  const entries = Array.isArray(body?.entry) ? body.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      const phoneNumberId = value?.metadata?.phone_number_id
        ? String(value.metadata.phone_number_id)
        : null;
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      if (messages.length === 0) continue;

      // Resolver negocio dueño del número (si usa WABA propio)
      const ownBiz = phoneNumberId
        ? await prisma.business.findFirst({
            where: { waPhoneNumberId: phoneNumberId, active: true },
            select: { id: true, whatsappMode: true },
          })
        : null;

      for (const msg of messages) {
        const fromDigits = String(msg?.from || "").replace(/\D/g, "");
        if (!fromDigits) continue;
        const last10 = fromDigits.slice(-10);

        const textRaw =
          msg?.text?.body ||
          msg?.button?.text ||
          msg?.button?.payload ||
          msg?.interactive?.button_reply?.title ||
          msg?.interactive?.button_reply?.id ||
          "";
        const normalized = String(textRaw).trim().toUpperCase();
        if (!normalized) continue;

        // Buscar clienta coincidente en el salón del WABA (o en salones con modo GLAMOS_MANAGED)
        const client = await prisma.client.findFirst({
          where: {
            active: true,
            ...(ownBiz
              ? { businessId: ownBiz.id }
              : { business: { whatsappMode: "GLAMOS_MANAGED", active: true } }),
            OR: [
              { phone: fromDigits },
              { phone: last10 },
              { phone: { endsWith: last10 } },
            ],
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, businessId: true, name: true },
        });

        const targetBusinessId = ownBiz?.id || client?.businessId || null;
        if (!targetBusinessId) continue;

        // Registrar mensaje entrante en bitácora
        await prisma.whatsAppLog
          .create({
            data: {
              businessId: targetBusinessId,
              clientId: client?.id || null,
              phone: fromDigits,
              direction: "INBOUND",
              kind: "INBOUND_REPLY",
              mode: ownBiz?.whatsappMode || "GLAMOS_MANAGED",
              status: "RECEIVED",
              providerMessageId: msg?.id ? String(msg.id) : null,
              bodyPreview: String(textRaw).slice(0, 300),
            },
          })
          .catch(() => {});

        if (!client) continue;

        // 1. Opt-out explícito
        if (["STOP", "BAJA", "NO MAS", "NO MÁS", "CANCELAR AVISOS"].includes(normalized)) {
          await prisma.client.update({
            where: { id: client.id },
            data: { whatsappOptIn: false },
          });
          continue;
        }

        // 2. Confirmar próxima cita en las siguientes 72h
        const now = new Date();
        const horizon = new Date(now.getTime() + 72 * 3600000);

        if (
          normalized.includes("CONFIRM") ||
          normalized === "SI" ||
          normalized === "SÍ" ||
          normalized === "OK"
        ) {
          const nextAppt = await prisma.appointment.findFirst({
            where: {
              businessId: targetBusinessId,
              clientId: client.id,
              active: true,
              status: "PENDING",
              start: { gte: now, lte: horizon },
            },
            orderBy: { start: "asc" },
            select: { id: true, start: true },
          });

          if (nextAppt) {
            await prisma.appointment.update({
              where: { id: nextAppt.id },
              data: { status: "CONFIRMED" },
            });
            await avisarAAdmins(targetBusinessId, {
              kind: "AVISO",
              title: `Cita confirmada por WhatsApp · ${client.name}`,
              body: `Respondió "${String(textRaw).slice(0, 80)}" y su cita quedó confirmada automáticamente.`,
              href: "/calendar",
              sourceType: "WA_CONFIRM",
              sourceId: nextAppt.id,
            }).catch(() => {});
          }
          continue;
        }

        // 3. Solicitud de reagendar o cancelar
        if (normalized.includes("REAGEND") || normalized.includes("CAMBI") || normalized.includes("CANCEL")) {
          await avisarAAdmins(targetBusinessId, {
            kind: "SOLICITUD",
            title: `${client.name} escribió por WhatsApp`,
            body: `Mensaje: "${String(textRaw).slice(0, 140)}". Revisa su cita en Agenda.`,
            href: "/calendar",
            sourceType: "WA_RESCHEDULE",
            sourceId: msg?.id ? String(msg.id) : `${client.id}:${Date.now()}`,
          }).catch(() => {});
        }
      }
    }
  }

  return NextResponse.json({ received: true });
}
