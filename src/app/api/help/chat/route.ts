import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { HELP_GUIDES, answerLocallyFromKnowledge } from "@/lib/helpKnowledge";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await req.json().catch(() => null);
    const question = String(body?.question || "").trim().slice(0, 600);
    const pathname = String(body?.pathname || "/").slice(0, 120);

    if (!question) {
      return NextResponse.json({ error: "Escribe tu pregunta." }, { status: 400 });
    }

    const localMatch = answerLocallyFromKnowledge(question);
    const geminiKey = process.env.GEMINI_API_KEY;

    // Si GEMINI_API_KEY está configurada en Vercel, usamos Gemini 2.5 Flash con el manual oficial
    if (geminiKey) {
      const knowledgeContext = HELP_GUIDES.map(
        (g) =>
          `- [${g.category}] ${g.title} (ruta: ${g.actionHref || "/ayuda"}): ${g.summary} Pasos: ${g.steps.join(
            " | "
          )}`
      ).join("\n");

      const systemPrompt = `Eres el Asistente de Ayuda oficial de GlamOS, un sistema de gestión para salones de belleza y uñas.
Responde SIEMPRE en español claro, amable y muy conciso (máximo 5 líneas o pasos cortos).
El usuario actual tiene rol "${session.role}" en el salón "${session.business.name}" y está en la pantalla "${pathname}".
Usa únicamente la documentación real de GlamOS de abajo; no inventes botones ni menús inexistentes.

DOCUMENTACIÓN OFICIAL DE GLAMOS:
${knowledgeContext}`;

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: question }] }],
              generationConfig: { temperature: 0.3, maxOutputTokens: 350 },
            }),
            signal: AbortSignal.timeout(10000),
          }
        );

        if (res.ok) {
          const data = await res.json().catch(() => null);
          const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (aiText) {
            return NextResponse.json({
              reply: aiText,
              links: localMatch.links,
              provider: "gemini",
            });
          }
        }
      } catch {
        // Respaldo transparente al motor local
      }
    }

    return NextResponse.json({
      reply: localMatch.reply,
      links: localMatch.links,
      provider: "knowledge",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo procesar tu consulta." },
      { status: err?.name === "AuthorizationError" ? 401 : 500 }
    );
  }
}
