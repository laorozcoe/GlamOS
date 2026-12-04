"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { PublicBookingConfig } from "@/lib/publicBooking";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  MessageCircle,
  Sparkles,
  User,
  AlertCircle,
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

function buildNext14Days(todayYmd: string) {
  const [y, m, d] = todayYmd.split("-").map(Number);
  const list: { ymd: string; dowLabel: string; dayNum: number; monthLabel: string; isToday: boolean }[] = [];
  for (let i = 0; i < 14; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i, 12, 0, 0));
    const ymd = dt.toISOString().slice(0, 10);
    list.push({
      ymd,
      dowLabel: i === 0 ? "Hoy" : DAYS_ES[dt.getUTCDay()],
      dayNum: dt.getUTCDate(),
      monthLabel: MONTHS_ES[dt.getUTCMonth()],
      isToday: i === 0,
    });
  }
  return list;
}

function fmtMoney(n: number) {
  return `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDatePretty(ymd: string) {
  const [y, m, d] = (ymd || "").split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return `${DAYS_ES[dt.getUTCDay()]} ${d} de ${MONTHS_ES[m - 1]}`;
}

function computeClientDeposit(total: number, type: "FIXED" | "PERCENT", val: number) {
  if (total <= 0) return 0;
  if (type === "PERCENT") {
    return Math.max(1, Math.min(total, Math.round((total * Math.min(100, Math.max(1, val))) / 100)));
  }
  return Math.max(1, Math.min(total, Math.round(val || 100)));
}

interface BookingResultSummary {
  statusLabel: string;
  paidOnline: boolean;
  businessName: string;
  businessPhone: string | null;
  clientName: string;
  employeeName: string;
  services: string;
  date: string;
  time: string;
  totalAmount: number;
  depositAmount: number;
}

export default function AgendarClient({
  initialConfig,
  todayYmd,
}: {
  initialConfig: PublicBookingConfig;
  todayYmd: string;
}) {
  const { business, categories, employees } = initialConfig;
  const days = useMemo(() => buildNext14Days(todayYmd), [todayYmd]);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [activeCatId, setActiveCatId] = useState<string>("ALL");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("ANY");
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [slots, setSlots] = useState<{ time: string; availableEmployeeIds: string[] }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string>("");

  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [choice, setChoice] = useState<"REQUEST" | "DEPOSIT">(
    business.publicBookingMode === "DEPOSIT_REQUIRED"
      ? "DEPOSIT"
      : business.publicBookingMode === "FLEXIBLE" && business.hasMpCheckout
      ? "DEPOSIT"
      : "REQUEST"
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BookingResultSummary | null>(null);
  const [checkingReturn, setCheckingReturn] = useState(false);

  // Aplicar colores de marca del salón
  useEffect(() => {
    if (!business.themeColors) return;
    Object.entries(business.themeColors).forEach(([k, v]) => {
      if (k.startsWith("--color-brand-") && typeof v === "string") {
        document.documentElement.style.setProperty(k, v);
      }
    });
  }, [business.themeColors]);

  // Leer ?e=<employeeId> o retorno de Mercado Pago (?pago=...&cita=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const empParam = sp.get("e");
    if (empParam && employees.some((e) => e.id === empParam)) {
      setSelectedEmployeeId(empParam);
    }
    const nameParam = sp.get("name");
    const phoneParam = sp.get("phone");
    if (nameParam) setClientName(nameParam.slice(0, 80));
    if (phoneParam) setClientPhone(phoneParam.slice(0, 20));

    const pago = sp.get("pago");
    const cita = sp.get("cita");
    const sim = sp.get("sim");
    if (cita && pago) {
      if (pago === "fallido") {
        setErrorMsg("El pago no se completó. Puedes intentar nuevamente o elegir otro horario.");
        return;
      }
      setCheckingReturn(true);
      fetch(
        `/api/public/booking-status?cita=${encodeURIComponent(cita)}${sim === "1" ? "&sim=1" : ""}`,
        { cache: "no-store" }
      )
        .then((r) => r.json())
        .then((data) => {
          if (data?.id) {
            const paidOnline =
              data.paymentStatus === "PARTIALLY_PAID" ||
              data.paymentStatus === "PAID" ||
              pago === "aprobado";
            setResult({
              statusLabel: paidOnline
                ? "¡Cita apartada y confirmada!"
                : "Pago en proceso de validación",
              paidOnline,
              businessName: data.businessName || business.name,
              businessPhone: data.businessPhone ?? business.phone,
              clientName: data.clientName,
              employeeName: data.employeeName,
              services: data.services,
              date: data.date,
              time: data.time,
              totalAmount: Number(data.totalAmount || 0),
              depositAmount: Number(data.depositAmount || 0),
            });
          }
        })
        .catch(() => {})
        .finally(() => setCheckingReturn(false));
    }
  }, [employees, business.name, business.phone]);

  const allServices = useMemo(
    () => categories.flatMap((c) => c.services.map((s) => ({ ...s, categoryId: c.id }))),
    [categories]
  );

  const visibleServices = useMemo(() => {
    if (activeCatId === "ALL") return allServices;
    return allServices.filter((s) => s.categoryId === activeCatId);
  }, [allServices, activeCatId]);

  const selectedServices = useMemo(
    () => allServices.filter((s) => selectedServiceIds.includes(s.id)),
    [allServices, selectedServiceIds]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((acc, s) => acc + Number(s.price || 0), 0),
    [selectedServices]
  );
  const totalDuration = useMemo(
    () => selectedServices.reduce((acc, s) => acc + Math.max(15, Number(s.duration) || 30), 0),
    [selectedServices]
  );
  const depositAmount = useMemo(
    () =>
      computeClientDeposit(
        totalPrice,
        business.publicBookingDepositType,
        business.publicBookingDepositValue
      ),
    [totalPrice, business.publicBookingDepositType, business.publicBookingDepositValue]
  );

  // Cargar horarios disponibles al entrar al paso 3 o cambiar día/especialista
  useEffect(() => {
    if (step !== 3 || totalDuration <= 0) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedTime("");
    setErrorMsg(null);

    fetch(
      `/api/public/availability?date=${encodeURIComponent(selectedDate)}&duration=${encodeURIComponent(
        String(totalDuration)
      )}&employeeId=${encodeURIComponent(selectedEmployeeId)}`,
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setSlots(Array.isArray(data?.slots) ? data.slots : []);
        }
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [step, selectedDate, selectedEmployeeId, totalDuration]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const digits = clientPhone.replace(/\D/g, "");
    if (clientName.trim().length < 2) {
      setErrorMsg("Por favor escribe tu nombre.");
      return;
    }
    if (digits.length < 8) {
      setErrorMsg("Escribe tu WhatsApp a 10 dígitos para confirmarte.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceIds: selectedServiceIds,
          employeeId: selectedEmployeeId === "ANY" ? null : selectedEmployeeId,
          date: selectedDate,
          time: selectedTime,
          clientName: clientName.trim(),
          clientPhone: digits,
          notes: notes.trim() || null,
          choice,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || "No se pudo completar tu reserva. Intenta de nuevo.");
        return;
      }

      if (data.mode === "DEPOSIT" && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.summary) {
        setResult({
          statusLabel: "¡Solicitud enviada!",
          paidOnline: false,
          businessName: data.summary.businessName,
          businessPhone: data.summary.businessPhone,
          clientName: data.summary.clientName,
          employeeName: data.summary.employeeName,
          services: data.summary.services,
          date: data.summary.date,
          time: data.summary.time,
          totalAmount: data.summary.totalAmount,
          depositAmount: 0,
        });
      }
    } catch {
      setErrorMsg("Sin conexión. Revisa tu internet e intenta nuevamente.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetBooking = () => {
    setResult(null);
    setStep(1);
    setSelectedServiceIds([]);
    setSelectedTime("");
    setNotes("");
    setErrorMsg(null);
    if (typeof window !== "undefined" && window.location.search.includes("cita=")) {
      window.history.replaceState({}, "", "/agendar");
    }
  };

  // Vista: Agenda pública desactivada
  if (business.publicBookingMode === "DISABLED") {
    return (
      <main className="min-h-dvh bg-gray-50 px-4 py-10 flex items-center justify-center dark:bg-gray-950">
        <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-7 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400">
            <CalendarDays size={28} />
          </div>
          <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">
            {business.name}
          </h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Las reservas en línea están pausadas por el momento. Escríbenos por WhatsApp y con gusto te agendamos.
          </p>
          {business.phone && (
            <a
              href={buildWhatsAppUrl(
                business.phone,
                `¡Hola ${business.name}! Me gustaría agendar una cita ✨`,
                business.countryCode
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle size={18} />
              Agendar por WhatsApp
            </a>
          )}
        </div>
      </main>
    );
  }

  // Vista: Verificando pago al volver de MP
  if (checkingReturn) {
    return (
      <main className="min-h-dvh bg-gray-50 flex flex-col items-center justify-center p-6 dark:bg-gray-950">
        <Loader2 className="h-9 w-9 animate-spin text-brand-500" />
        <p className="mt-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
          Confirmando tu reserva…
        </p>
      </main>
    );
  }

  // Vista: Confirmación final
  if (result) {
    const waText = result.paidOnline
      ? `¡Hola ${result.businessName}! Acabo de apartar mi cita con anticipo (${fmtMoney(
          result.depositAmount
        )}): ${result.services} el ${fmtDatePretty(result.date)} a las ${result.time} con ${
          result.employeeName
        }. Mi nombre es ${result.clientName} ✨`
      : `¡Hola ${result.businessName}! Acabo de solicitar cita en línea: ${result.services} el ${fmtDatePretty(
          result.date
        )} a las ${result.time} con ${result.employeeName}. Mi nombre es ${result.clientName} ✨`;

    return (
      <main className="min-h-dvh bg-gray-50 px-4 py-8 dark:bg-gray-950">
        <div className="mx-auto max-w-md space-y-5">
          <div className="rounded-3xl border border-gray-200 bg-white p-6 sm:p-7 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400">
              <CheckCircle2 size={32} />
            </div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">
              {result.statusLabel}
            </h1>
            <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-400">
              {result.paidOnline
                ? "Tu lugar quedó reservado. El anticipo se descontará del total el día de tu visita."
                : "El salón recibió tu solicitud y te confirmará por WhatsApp muy pronto."}
            </p>

            <div className="mt-5 space-y-2.5 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-left text-sm dark:border-gray-800 dark:bg-gray-800/60">
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Salón</span>
                <span className="font-semibold text-gray-900 dark:text-white text-right">
                  {result.businessName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Servicios</span>
                <span className="font-semibold text-gray-900 dark:text-white text-right">
                  {result.services}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Especialista</span>
                <span className="font-semibold text-gray-900 dark:text-white text-right">
                  {result.employeeName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-500">Fecha y hora</span>
                <span className="font-semibold text-gray-900 dark:text-white text-right">
                  {fmtDatePretty(result.date)} · {result.time}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-gray-200 pt-2 dark:border-gray-700">
                <span className="text-gray-500">Total estimado</span>
                <span className="font-extrabold text-gray-900 dark:text-white">
                  {fmtMoney(result.totalAmount)}
                </span>
              </div>
              {result.depositAmount > 0 && (
                <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-400">
                  <span>Anticipo pagado</span>
                  <span className="font-bold">{fmtMoney(result.depositAmount)}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {result.businessPhone && (
                <a
                  href={buildWhatsAppUrl(result.businessPhone, waText, business.countryCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle size={18} />
                  Enviar confirmación por WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={resetBooking}
                className="inline-flex w-full items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                Agendar otra cita
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const selectedEmpName =
    selectedEmployeeId === "ANY"
      ? "Cualquiera disponible"
      : employees.find((e) => e.id === selectedEmployeeId)?.name || "Especialista";

  const canPayOnline =
    business.hasMpCheckout &&
    (business.publicBookingMode === "DEPOSIT_REQUIRED" ||
      business.publicBookingMode === "FLEXIBLE");

  return (
    <main className="min-h-dvh bg-gray-50 pb-28 dark:bg-gray-950">
      {/* Encabezado de marca del salón */}
      <header className="bg-brand-600 text-white px-4 pt-6 pb-8 rounded-b-3xl shadow-sm">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-xs">
              <Sparkles size={12} />
              Agenda en línea
            </span>
            <span className="text-xs font-medium text-white/80">Paso {step} de 4</span>
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            {business.logoSrc && (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-1 shadow-xs">
                <img
                  src={business.logoSrc}
                  alt={business.name}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold tracking-tight truncate">{business.name}</h1>
              {business.address && (
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
                  <MapPin size={13} className="shrink-0" />
                  <span className="truncate">{business.address}</span>
                </p>
              )}
            </div>
          </div>
          {business.publicBookingNote && (
            <p className="mt-2.5 rounded-xl bg-white/12 px-3 py-2 text-xs leading-relaxed text-white/95">
              {business.publicBookingNote}
            </p>
          )}

          {/* Barra de progreso */}
          <div className="mt-4 grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((s) => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all ${
                  s <= step ? "bg-white" : "bg-white/30"
                }`}
              />
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto -mt-4 max-w-lg px-4">
        {errorMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* PASO 1: SERVICIOS */}
        {step === 1 && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                1. ¿Qué servicio te gustaría?
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Puedes elegir uno o varios servicios para tu cita.
              </p>

              {categories.length > 1 && (
                <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setActiveCatId("ALL")}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      activeCatId === "ALL"
                        ? "bg-brand-600 text-white"
                        : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                  >
                    Todos
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCatId(cat.id)}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        activeCatId === cat.id
                          ? "bg-brand-600 text-white"
                          : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visibleServices.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
                Este salón aún no ha publicado servicios disponibles.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleServices.map((svc) => {
                  const selected = selectedServiceIds.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => toggleService(svc.id)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all flex items-center justify-between gap-3 ${
                        selected
                          ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-500 dark:bg-brand-950/30"
                          : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm sm:text-base text-gray-900 dark:text-white">
                          {svc.name}
                        </p>
                        {svc.description && (
                          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                            {svc.description}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} />
                            {svc.duration} min
                          </span>
                          <span className="font-bold text-gray-900 dark:text-white text-sm">
                            {fmtMoney(svc.price)}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          selected
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-800"
                        }`}
                      >
                        {selected && <Check size={15} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PASO 2: ESPECIALISTA */}
        {step === 2 && (
          <section className="space-y-3">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400"
              >
                <ChevronLeft size={14} /> Cambiar servicios
              </button>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                2. ¿Con quién prefieres atenderte?
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Elige a tu especialista favorita o deja &quot;Cualquiera&quot; para ver más horarios.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedEmployeeId("ANY");
                setStep(3);
              }}
              className={`w-full rounded-2xl border p-4 text-left flex items-center gap-3.5 transition-all ${
                selectedEmployeeId === "ANY"
                  ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-500 dark:bg-brand-950/30"
                  : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900"
              }`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
                <Sparkles size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm text-gray-900 dark:text-white">
                  Cualquiera disponible
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Muestra todos los horarios libres del salón
                </p>
              </div>
              <ChevronRight size={18} className="text-gray-400 shrink-0" />
            </button>

            <div className="space-y-2.5">
              {employees.map((emp) => {
                const selected = selectedEmployeeId === emp.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setSelectedEmployeeId(emp.id);
                      setStep(3);
                    }}
                    className={`w-full rounded-2xl border p-4 text-left flex items-center gap-3.5 transition-all ${
                      selected
                        ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-500 dark:bg-brand-950/30"
                        : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900"
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-900 text-sm font-bold text-white dark:bg-brand-600">
                      {emp.initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-gray-900 dark:text-white truncate">
                        {emp.name}
                      </p>
                      {emp.bio && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {emp.bio}
                        </p>
                      )}
                    </div>
                    <ChevronRight size={18} className="text-gray-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* PASO 3: DÍA Y HORA */}
        {step === 3 && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400"
              >
                <ChevronLeft size={14} /> Cambiar especialista ({selectedEmpName.split(" ")[0]})
              </button>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                3. Elige día y horario
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Duración estimada: {totalDuration} min
              </p>

              {/* Selector de 14 días */}
              <div className="mt-3.5 flex gap-2 overflow-x-auto pb-1">
                {days.map((d) => {
                  const active = selectedDate === d.ymd;
                  return (
                    <button
                      key={d.ymd}
                      type="button"
                      onClick={() => setSelectedDate(d.ymd)}
                      className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border py-2.5 px-2 transition-all ${
                        active
                          ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                          : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                      }`}
                    >
                      <span className="text-[11px] font-semibold opacity-85">{d.dowLabel}</span>
                      <span className="text-lg font-extrabold leading-tight">{d.dayNum}</span>
                      <span className="text-[10px] uppercase opacity-75">{d.monthLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                Horarios disponibles · {fmtDatePretty(selectedDate)}
              </p>

              {loadingSlots ? (
                <div className="py-10 flex flex-col items-center text-gray-400">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
                  <span className="mt-2 text-xs">Buscando espacios libres…</span>
                </div>
              ) : slots.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                    Sin espacios disponibles este día
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    Prueba otro día arriba o selecciona &quot;Cualquiera disponible&quot;.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.map((slot) => {
                    const active = selectedTime === slot.time;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => setSelectedTime(slot.time)}
                        className={`rounded-xl border py-2.5 text-sm font-bold transition-all ${
                          active
                            ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                            : "border-gray-200 bg-gray-50 text-gray-800 hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        }`}
                      >
                        {slot.time}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* PASO 4: DATOS Y CONFIRMACIÓN */}
        {step === 4 && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400"
              >
                <ChevronLeft size={14} /> Cambiar día u hora
              </button>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                4. Tus datos para apartar
              </h2>

              {/* Resumen compacto */}
              <div className="mt-3 rounded-xl bg-gray-50 p-3.5 text-xs space-y-1.5 dark:bg-gray-800/70">
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Servicios</span>
                  <span className="font-semibold text-gray-900 dark:text-white text-right">
                    {selectedServices.map((s) => s.name).join(" + ")}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Especialista</span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {selectedEmpName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Fecha y hora</span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {fmtDatePretty(selectedDate)} · {selectedTime} ({totalDuration} min)
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-gray-200 pt-1.5 dark:border-gray-700 text-sm">
                  <span className="font-semibold text-gray-700 dark:text-gray-300">Total</span>
                  <span className="font-extrabold text-gray-900 dark:text-white">
                    {fmtMoney(totalPrice)}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4 space-y-3.5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Tu nombre *
                </label>
                <div className="relative">
                  <User
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Ej. Andrea López"
                    className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-900 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Tu WhatsApp (10 dígitos) *
                </label>
                <div className="relative">
                  <MessageCircle
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="Ej. 3312345678"
                    className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-900 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Nota o referencia (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Quiero diseño sencillo, traigo retiro..."
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>

              {/* Opción de pago / confirmación cuando el salón es FLEXIBLE */}
              {business.publicBookingMode === "FLEXIBLE" && canPayOnline && (
                <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                  <p className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    ¿Cómo quieres confirmar tu lugar?
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => setChoice("DEPOSIT")}
                      className={`rounded-xl border p-3 text-left transition-all flex items-start gap-2.5 ${
                        choice === "DEPOSIT"
                          ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-500 dark:bg-brand-950/30"
                          : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                      }`}
                    >
                      <CreditCard size={18} className="mt-0.5 text-brand-600 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                          Apartar al instante con anticipo ({fmtMoney(depositAmount)})
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          Pago seguro con Mercado Pago. Se descuenta de tu total el día de la cita.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setChoice("REQUEST")}
                      className={`rounded-xl border p-3 text-left transition-all flex items-start gap-2.5 ${
                        choice === "REQUEST"
                          ? "border-brand-500 bg-brand-50/70 ring-1 ring-brand-500 dark:bg-brand-950/30"
                          : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                      }`}
                    >
                      <CalendarDays size={18} className="mt-0.5 text-gray-600 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                          Solo solicitar cita (esperar confirmación)
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          Sin pago ahora. El salón te confirmará por WhatsApp.
                        </p>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {business.publicBookingMode === "DEPOSIT_REQUIRED" && (
                <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3 text-xs text-brand-800 dark:border-brand-800/60 dark:bg-brand-950/30 dark:text-brand-200">
                  <strong>Anticipo para apartar: {fmtMoney(depositAmount)}</strong> (se descuenta de tu total el día de la cita). Tu horario queda bloqueado 15 min mientras completas el pago seguro en Mercado Pago.
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-2xl bg-brand-600 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    Procesando…
                  </>
                ) : choice === "DEPOSIT" && canPayOnline ? (
                  <>
                    <CreditCard size={17} />
                    Pagar anticipo ({fmtMoney(depositAmount)}) y apartar
                  </>
                ) : (
                  <>
                    <Check size={17} />
                    Solicitar mi cita
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Barra fija inferior en pasos 1 y 3 */}
      {step === 1 && selectedServices.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur-md px-4 py-3 safe-area-pb dark:border-gray-800 dark:bg-gray-900/95">
          <div className="mx-auto max-w-lg flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {selectedServices.length}{" "}
                {selectedServices.length === 1 ? "servicio" : "servicios"} · {totalDuration} min
              </p>
              <p className="text-lg font-extrabold text-gray-900 dark:text-white">
                {fmtMoney(totalPrice)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-2xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-xs hover:bg-brand-700 inline-flex items-center gap-1.5"
            >
              Continuar
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && selectedTime && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur-md px-4 py-3 safe-area-pb dark:border-gray-800 dark:bg-gray-900/95">
          <div className="mx-auto max-w-lg flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Horario elegido</p>
              <p className="text-sm font-extrabold text-gray-900 dark:text-white">
                {fmtDatePretty(selectedDate)} · {selectedTime}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="rounded-2xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-xs hover:bg-brand-700 inline-flex items-center gap-1.5"
            >
              Continuar
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
