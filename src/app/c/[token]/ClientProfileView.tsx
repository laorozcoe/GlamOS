"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { ClientLoyaltyProfile } from "@/lib/loyalty";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import {
  CalendarDays,
  CalendarPlus,
  Check,
  Copy,
  Gift,
  History,
  MapPin,
  MessageCircle,
  Sparkles,
  Ticket,
} from "lucide-react";

const DAYS_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function fmtDatePretty(ymd: string): string {
  const [y, m, d] = (ymd || "").split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return `${DAYS_ES[dt.getUTCDay()]} ${d} ${MONTHS_ES[m - 1]}`;
}

function fmtMoney(n: number) {
  return `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function ClientProfileView({
  profile,
}: {
  profile: ClientLoyaltyProfile;
}) {
  const { business, client, stamps, coupons, upcomingAppointments, recentVisits } = profile;
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Aplicar colores de marca del salón
  useEffect(() => {
    if (!business.themeColors) return;
    Object.entries(business.themeColors).forEach(([k, v]) => {
      if (k.startsWith("--color-brand-") && typeof v === "string") {
        document.documentElement.style.setProperty(k, v);
      }
    });
  }, [business.themeColors]);

  const firstName = (client.name || "Clienta").trim().split(/\s+/)[0];
  const remaining = Math.max(0, stamps.goal - stamps.current);
  const activeCoupons = coupons.filter((c) => !c.used && !c.expired);
  const pastCoupons = coupons.filter((c) => c.used || c.expired);

  // URL prellenada para agendar en 2 toques
  const agendarParams = new URLSearchParams();
  if (client.favoriteEmployeeId) agendarParams.set("e", client.favoriteEmployeeId);
  if (client.name) agendarParams.set("name", client.name);
  if (client.phone) agendarParams.set("phone", client.phone);
  const agendarHref = `/agendar${agendarParams.toString() ? `?${agendarParams.toString()}` : ""}`;

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
  };

  return (
    <main className="min-h-dvh bg-gray-50 pb-12 dark:bg-gray-950">
      {/* Header de marca */}
      <header className="bg-brand-600 text-white px-4 pt-6 pb-10 rounded-b-3xl shadow-sm">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              {business.logoSrc ? (
                <img
                  src={business.logoSrc}
                  alt={business.name}
                  className="h-4 w-4 rounded-full bg-white object-contain p-0.5"
                />
              ) : (
                <Sparkles size={12} />
              )}
              {business.name}
            </span>
            {stamps.total > 0 && (
              <span className="text-xs font-semibold text-white/90">
                {stamps.total} {stamps.total === 1 ? "visita" : "visitas"}
              </span>
            )}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">
            ¡Hola, {firstName}! ✨
          </h1>
          <p className="mt-1 text-xs text-white/85">
            Tu tarjeta personal de beneficios y citas (sin contraseña).
          </p>
          {business.address && (
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-white/75">
              <MapPin size={12} className="shrink-0" />
              <span className="truncate">{business.address}</span>
            </p>
          )}
        </div>
      </header>

      <div className="mx-auto -mt-6 max-w-lg px-4 space-y-4">
        {/* TARJETA VISUAL DE SELLOS */}
        {business.loyaltyEnabled && (
          <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-300">
                  <Gift size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
                    Tarjeta de Sellos
                  </h2>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {stamps.current} de {stamps.goal} sellos acumulados
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-extrabold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                {stamps.current}/{stamps.goal}
              </span>
            </div>

            {/* Cuadrícula de sellos */}
            <div className="mt-4 grid grid-cols-5 gap-2.5">
              {Array.from({ length: stamps.goal }).map((_, idx) => {
                const filled = idx < stamps.current;
                const isLast = idx === stamps.goal - 1;
                return (
                  <div
                    key={idx}
                    className={`aspect-square rounded-2xl flex items-center justify-center border-2 transition-all ${
                      filled
                        ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                        : isLast
                        ? "border-dashed border-brand-300 bg-brand-50/60 text-brand-500 dark:border-brand-700 dark:bg-brand-950/30 dark:text-brand-400"
                        : "border-dashed border-gray-200 bg-gray-50 text-gray-300 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-600"
                    }`}
                  >
                    {filled ? (
                      <Check size={22} strokeWidth={3} />
                    ) : isLast ? (
                      <Gift size={20} />
                    ) : (
                      <span className="text-xs font-bold">{idx + 1}</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 rounded-2xl bg-gray-50 px-3.5 py-2.5 text-xs text-gray-700 dark:bg-gray-800/70 dark:text-gray-300">
              {activeCoupons.length > 0 ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  🎉 ¡Tienes {activeCoupons.length}{" "}
                  {activeCoupons.length === 1 ? "premio disponible" : "premios disponibles"} abajo para canjear en tu próxima cita!
                </span>
              ) : remaining === 1 ? (
                <span>
                  ¡Estás a <strong>1 visita</strong> de ganar:{" "}
                  <strong>{business.loyaltyRewardTitle}</strong>!
                </span>
              ) : (
                <span>
                  Te faltan <strong>{remaining} visitas</strong> para ganar:{" "}
                  <strong>{business.loyaltyRewardTitle}</strong>.
                </span>
              )}
            </div>
          </section>
        )}

        {/* CUPONES / PREMIOS GANADOS */}
        {coupons.length > 0 && (
          <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-xs space-y-3 dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center gap-2">
              <Ticket size={18} className="text-brand-600 dark:text-brand-400" />
              <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
                Mis Premios y Cupones
              </h2>
            </div>

            {activeCoupons.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2 dark:border-emerald-800/60 dark:bg-emerald-950/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                      Disponible en caja
                    </span>
                    <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Vigente hasta el {fmtDatePretty(c.endDate)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-emerald-200 dark:bg-gray-900 dark:border-emerald-800/60">
                  <span className="font-mono text-sm font-extrabold tracking-wider text-emerald-700 dark:text-emerald-300">
                    {c.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(c.code)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {copiedCode === c.code ? <Check size={13} /> : <Copy size={13} />}
                    {copiedCode === c.code ? "Copiado" : "Copiar"}
                  </button>
                </div>
              </div>
            ))}

            {pastCoupons.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {pastCoupons.slice(0, 3).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400"
                  >
                    <span className="truncate font-medium">
                      {c.code} · {c.name}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {c.used ? "Canjeado" : "Vencido"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* BOTÓN PRINCIPAL DE RE-AGENDAMIENTO */}
        <section className="flex flex-col gap-2">
          {business.publicBookingEnabled && (
            <Link
              href={agendarHref}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-5 py-4 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700 transition-colors"
            >
              <CalendarPlus size={18} />
              Agendar mi siguiente cita
            </Link>
          )}
          {business.phone && (
            <a
              href={buildWhatsAppUrl(
                business.phone,
                `¡Hola ${business.name}! Soy ${client.name} y te escribo desde mi tarjeta de clienta ✨`,
                business.countryCode
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              <MessageCircle size={17} />
              Escribir por WhatsApp al salón
            </a>
          )}
        </section>

        {/* PRÓXIMAS CITAS */}
        <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-xs space-y-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} className="text-brand-600 dark:text-brand-400" />
            <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
              Mis Próximas Citas
            </h2>
          </div>

          {upcomingAppointments.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              No tienes citas agendadas por ahora.
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcomingAppointments.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-gray-100 bg-gray-50 p-3.5 text-xs space-y-1 dark:border-gray-800 dark:bg-gray-800/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gray-900 dark:text-white">
                      {fmtDatePretty(a.date)} · {a.time}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        a.status === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                      }`}
                    >
                      {a.status === "CONFIRMED" ? "Confirmada" : "Pendiente"}
                    </span>
                  </div>
                  <p className="text-gray-700 dark:text-gray-300 font-medium">{a.services}</p>
                  <p className="text-gray-500 dark:text-gray-400">
                    Con {a.employeeName.split(" ")[0]} · {fmtMoney(a.totalAmount)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* HISTORIAL RECIENTE */}
        {recentVisits.length > 0 && (
          <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-xs space-y-3 dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center gap-2">
              <History size={18} className="text-gray-500" />
              <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
                Visitas Recientes
              </h2>
            </div>

            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {recentVisits.map((v) => (
                <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 dark:text-white truncate">
                      {v.services}
                    </p>
                    <p className="text-gray-500 dark:text-gray-400">
                      {fmtDatePretty(v.date)} · {v.employeeName.split(" ")[0]}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-gray-700 dark:text-gray-300">
                    {fmtMoney(v.total)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
