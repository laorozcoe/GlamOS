"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { contextualQuestionsForPath } from "@/lib/helpKnowledge";
import { Sparkles, X, Send, ArrowUpRight, BookOpen, Loader2 } from "lucide-react";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
  links?: { label: string; href: string }[];
}

export default function HelpAssistantWidget() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "¡Hola! Soy tu Asistente GlamOS ✨ Pregúntame cómo hacer cualquier cosa en el sistema o elige una duda rápida abajo.",
    },
  ]);

  const suggestions = useMemo(() => contextualQuestionsForPath(pathname), [pathname]);

  const ask = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || sending) return;

    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: "user", text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/help/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, pathname }),
      });
      const data = await res.json().catch(() => null);
      const reply =
        res.ok && data?.reply
          ? String(data.reply)
          : data?.error || "No pude responder ahorita. Revisa el Centro de Ayuda.";

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: reply,
          links: Array.isArray(data?.links) ? data.links : undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "Sin conexión en este momento. Puedes abrir el manual en /ayuda.",
          links: [{ label: "Abrir Centro de Ayuda", href: "/ayuda" }],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Botón flotante discreto (arriba de MobileBottomNav en móvil) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Asistente GlamOS"
          className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-3 text-xs sm:text-sm font-bold text-white shadow-lg hover:bg-brand-700 active:scale-95 transition-all"
        >
          <Sparkles size={17} />
          <span className="hidden sm:inline">Asistente IA</span>
        </button>
      )}

      {/* Ventana del Asistente */}
      {open && (
        <div
          role="dialog"
          aria-label="Asistente de ayuda GlamOS"
          className="fixed bottom-20 right-3 left-3 sm:left-auto sm:right-6 lg:bottom-6 z-50 sm:w-[370px] max-h-[75dvh] flex flex-col rounded-3xl border border-gray-200 bg-white shadow-2xl overflow-hidden dark:border-gray-800 dark:bg-gray-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-brand-600 px-4 py-3.5 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={18} className="shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight truncate">Asistente GlamOS</p>
                <p className="text-[11px] text-white/80 leading-tight truncate">
                  Guía paso a paso al instante
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Link
                href="/ayuda"
                onClick={() => setOpen(false)}
                title="Abrir Centro de Ayuda completo"
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/25"
              >
                <BookOpen size={13} />
                Manual
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar asistente"
                className="rounded-lg p-1.5 hover:bg-white/20"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* Mensajes */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-gray-50 dark:bg-gray-950/60">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-brand-600 text-white rounded-br-sm"
                      : "bg-white text-gray-800 border border-gray-200 rounded-bl-sm dark:bg-gray-900 dark:text-gray-200 dark:border-gray-800"
                  }`}
                >
                  {m.text}
                </div>
                {m.links && m.links.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {m.links.map((l) => (
                      <Link
                        key={l.href}
                        href={l.href}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-[11px] font-bold text-brand-700 hover:bg-brand-100 dark:border-brand-800/60 dark:bg-brand-950/40 dark:text-brand-300"
                      >
                        {l.label}
                        <ArrowUpRight size={12} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-1.5 text-xs text-gray-400 px-1">
                <Loader2 size={14} className="animate-spin" />
                Buscando respuesta…
              </div>
            )}

            {/* Sugerencias rápidas contextuales */}
            {messages.length <= 2 && !sending && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-semibold text-gray-400">Preguntas frecuentes aquí:</p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => ask(s)}
                      className="rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-gray-700 hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex items-center gap-2 border-t border-gray-200 bg-white p-2.5 dark:border-gray-800 dark:bg-gray-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe tu duda aquí..."
              className="h-10 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs sm:text-sm text-gray-900 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Enviar pregunta"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
