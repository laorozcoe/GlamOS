import React, { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import Label from "../form/Label";
import Button from "../ui/button/Button";
import InputField from "../form/input/InputField";
import {
  Trash2,
  Search,
  QrCode,
  X,
  Tag,
  CheckCircle,
  AlertCircle,
  Loader2,
  XCircle,
  Sparkles,
  CreditCard,
  AlertTriangle,
  RefreshCw,
  ChevronDown,
  Smartphone,
} from "lucide-react";
import { validateCoupon } from "@/app/(admin)/(others-pages)/coupons/actions";
import {
  getActiveTerminals,
  checkTerminalsStatus,
  changeMpDeviceMode,
} from "@/app/(admin)/(others-pages)/settings/actions";
import { getActivePromotions } from "@/app/(admin)/(others-pages)/promotions/actions";
import { applyPromotions, PromotionResult } from "@/lib/applyPromotions";
import { QRScannerModal } from "./QRScannerModal";
import { CouponSearchModal } from "./CouponSearchModal";
import { useBusiness } from "@/context/BusinessContext";
import { toast } from "react-toastify";

interface PaymentItem {
  method: "CASH" | "CARD" | "TRANSFER";
  amount: number;
  received: number;
  change: number;
  terminalId?: string | null;
  mpPaymentId?: string | null;
  mpFee?: number | null;
  mpNetReceived?: number | null;
  mpTaxes?: number | null;
  mpReleaseDate?: string | null;
}

interface AppliedCoupon {
  id: string;
  code: string;
  name: string;
  category: string;
  type: string;
  value: number;
}

type TerminalStatus =
  | "idle"
  | "creating"
  | "connecting"
  | "waiting"
  | "processing"
  | "approved"
  | "rejected"
  | "cancelled";

function TerminalAvisoBox({ aviso }: { aviso: string | null }) {
  if (!aviso) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      {aviso}
    </div>
  );
}

function TerminalBotones({
  onCancelar,
  onReconsultar,
  onReenviar,
  reconsultando,
  showResend = false,
}: {
  onCancelar: () => void;
  onReconsultar: () => void;
  onReenviar?: () => void;
  reconsultando: boolean;
  showResend?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {showResend && onReenviar && (
        <button
          type="button"
          onClick={onReenviar}
          className="min-h-11 w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          Cancelar y reenviar a la terminal
        </button>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onReconsultar}
          disabled={reconsultando}
          className="min-h-11 flex-1 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
        >
          {reconsultando ? "Consultando…" : "Volver a consultar"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          className="min-h-11 flex-1 rounded-xl border border-red-200 dark:border-red-900/50 px-3 text-sm font-semibold text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20"
        >
          Cancelar cobro
        </button>
      </div>
    </div>
  );
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  total: number;
  /** Lo que la clienta ya dejo de anticipo. Se descuenta de lo que se cobra hoy. */
  anticipado?: number;
  onFinalize: (paymentData: any) => void;
  cartItems?: { serviceId?: string | null; price: number }[];
  /** Especialista de la cita/venta: si tiene terminal MP asignada, se preselecciona sola. */
  employeeId?: string | null;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  total,
  anticipado = 0,
  onFinalize,
  cartItems = [],
  employeeId = null,
}) => {
  const business = useBusiness();

  // ---- Pagos ----
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "TRANSFER">("CASH");
  const [amountReceived, setAmountReceived] = useState<string>("");

  // ---- Promociones ----
  const [promotionResult, setPromotionResult] = useState<PromotionResult | null>(null);

  // ---- Cupón (colapsable para ahorrar espacio en celular) ----
  const [showCouponSection, setShowCouponSection] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [tokenId, setTokenId] = useState<string | null>(null);
  const [coveredServiceIds, setCoveredServiceIds] = useState<string[]>([]);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  // ---- Terminal MP ----
  const [terminals, setTerminals] = useState<any[]>([]);
  const [terminalModes, setTerminalModes] = useState<Record<string, string>>({});
  const [modesLoading, setModesLoading] = useState(false);
  const [terminalToConfigure, setTerminalToConfigure] = useState<any | null>(null);
  const [manualConfigTerminal, setManualConfigTerminal] = useState<any | null>(null);
  const [configuringMode, setConfiguringMode] = useState(false);

  const [selectedTerminalId, setSelectedTerminalId] = useState<string>("");
  const [terminalStatus, setTerminalStatus] = useState<TerminalStatus>("idle");
  const [terminalError, setTerminalError] = useState<string | null>(null);
  const [terminalMpFee, setTerminalMpFee] = useState<number | null>(null);
  const [terminalAviso, setTerminalAviso] = useState<string | null>(null);
  const [segundosEsperando, setSegundosEsperando] = useState(0);
  const [reconsultando, setReconsultando] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollInFlightRef = useRef(false);
  const currentIntentIdRef = useRef<string | null>(null);
  const openPollsRef = useRef(0);
  const fallosRef = useRef(0);
  const inicioRef = useRef(0);
  const montoEnCursoRef = useRef(0);
  const cubreTodoRef = useRef(false);
  const terminalEnCursoRef = useRef<string | null>(null);
  const autoFinalizedRef = useRef(false);

  const POLL_MS = 2500;
  // 36 x 2.5s = 90s para dar margen a una terminal dormida
  const MAX_OPEN_POLLS = 36;
  const MAX_FALLOS = 24;
  const TOPE_TOTAL_MS = 6 * 60 * 1000;

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    pollInFlightRef.current = false;
  };

  useEffect(() => {
    const activo = ["creating", "connecting", "waiting", "processing"].includes(terminalStatus);
    if (!activo) return;
    const id = setInterval(() => {
      setSegundosEsperando(
        inicioRef.current ? Math.floor((Date.now() - inicioRef.current) / 1000) : 0
      );
    }, 1000);
    return () => clearInterval(id);
  }, [terminalStatus]);

  // Cancela en MP un intent que quedó en OPEN (cancelable) para no dejar la terminal trabada.
  const cancelStuckIntent = async (intentId: string | null) => {
    const terminal = terminals.find(
      (t) => t.id === (terminalEnCursoRef.current || selectedTerminalId)
    );
    if (!intentId || !terminal || !business?.id) return;
    try {
      await fetch("/api/mp/payment-intent", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posId: terminal.posId, businessId: business.id, intentId }),
      });
    } catch {
      // silencioso
    }
  };

  // Reset completo al abrir
  useEffect(() => {
    if (isOpen) {
      setPayments([]);
      setAmountReceived("");
      setPaymentMethod("CASH");
      setShowCouponSection(false);
      setCouponInput("");
      setAppliedCoupon(null);
      setDiscountAmount(0);
      setTokenId(null);
      setCoveredServiceIds([]);
      setCouponError(null);
      setPromotionResult(null);
      setTerminalStatus("idle");
      setTerminalError(null);
      setTerminalMpFee(null);
      setTerminalAviso(null);
      setSegundosEsperando(0);
      setReconsultando(false);
      currentIntentIdRef.current = null;
      terminalEnCursoRef.current = null;
      openPollsRef.current = 0;
      fallosRef.current = 0;
      inicioRef.current = 0;
      autoFinalizedRef.current = false;
      stopPolling();

      getActiveTerminals()
        .then((t) => {
          setTerminals(t);
          if (t.length === 1) {
            setSelectedTerminalId(t[0].id);
          } else if (t.length > 1) {
            // Prioridad: terminal asignada a la especialista de la cita -> terminal principal -> primera
            const own = employeeId ? t.find((x: any) => x.employeeId === employeeId) : null;
            const def = t.find((x: any) => x.isDefault);
            setSelectedTerminalId(own ? own.id : def ? def.id : t[0].id);
          } else {
            setSelectedTerminalId("");
          }

          if (t.length > 0) {
            setModesLoading(true);
            checkTerminalsStatus(t)
              .then((modes) => {
                setTerminalModes(modes);
                setModesLoading(false);
              })
              .catch(() => setModesLoading(false));
          } else {
            setModesLoading(false);
          }
        })
        .catch(() => setTerminals([]));

      if (business?.id && cartItems.length > 0) {
        getActivePromotions(business.id)
          .then((promos) => {
            const result = applyPromotions(cartItems, promos);
            if (result.applied.length > 0) setPromotionResult(result);
          })
          .catch(() => null);
      }
    }
    return () => stopPolling();
  }, [isOpen]);

  // ---- Cálculos ----
  const promoDiscount = promotionResult?.totalDiscount ?? 0;
  const subtotalAfterPromo = Math.max(0, total - promoDiscount);
  const effectiveTotal = Math.max(0, subtotalAfterPromo - discountAmount);

  const anticipoAplicado = Math.min(anticipado, effectiveTotal);
  const aCobrar = Math.max(0, effectiveTotal - anticipoAplicado);
  const totalPaid = payments.reduce((acc, p) => acc + p.amount, 0);
  const balanceRemaining = Math.max(0, aCobrar - totalPaid);

  const enteredNum = Number(amountReceived);
  const hasValidEntered = amountReceived.trim() !== "" && Number.isFinite(enteredNum) && enteredNum > 0;

  // Monto efectivo al cobrar/agregar (si está vacío, cobra el saldo completo!)
  const resolvedAmount = hasValidEntered ? enteredNum : balanceRemaining;
  const isPartialAmount = hasValidEntered && enteredNum < balanceRemaining - 0.001;

  const changeAmountDynamic =
    paymentMethod === "CASH" && resolvedAmount > balanceRemaining
      ? Math.max(0, resolvedAmount - balanceRemaining)
      : 0;

  const isTerminalActive = ["creating", "connecting", "waiting", "processing"].includes(
    terminalStatus
  );
  const cardUsesTerminal = paymentMethod === "CARD" && terminals.length > 0;
  const selectedTerminal = terminals.find((t) => t.id === selectedTerminalId) || null;
  const selectedTerminalMode = selectedTerminal
    ? terminalModes[String(selectedTerminal.posId || "").trim()]
    : undefined;
  const selectedTerminalIsStandalone =
    cardUsesTerminal && !!selectedTerminal && !modesLoading && selectedTerminalMode !== "PDV";

  const chargeAmountPreview = hasValidEntered
    ? Math.min(enteredNum, balanceRemaining)
    : balanceRemaining;

  // Chips rápidos de billetes en efectivo
  const cashQuickOptions = (() => {
    const bills = [100, 200, 500, 1000];
    const filtered = bills.filter((b) => b > balanceRemaining);
    return filtered.slice(0, 3);
  })();

  // ---- Cupón handlers ----
  const applyCoupon = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setCouponLoading(true);
    setCouponError(null);
    try {
      const result = await validateCoupon(trimmed, subtotalAfterPromo, cartItems);
      if (!result.valid) {
        setCouponError(result.error);
        return;
      }

      if (anticipado > 0 && subtotalAfterPromo - result.discount < anticipado) {
        const margen = Math.max(0, subtotalAfterPromo - anticipado);
        setCouponError(
          margen > 0
            ? `Ese cupón descuenta $${result.discount.toLocaleString()} y solo se pueden descontar $${margen.toLocaleString()}: ya dejó $${anticipado.toLocaleString()} de anticipo.`
            : `No se puede aplicar: el anticipo de $${anticipado.toLocaleString()} ya cubre el servicio completo.`
        );
        return;
      }

      setAppliedCoupon(result.coupon);
      setDiscountAmount(result.discount);
      setTokenId(result.tokenId ?? null);
      setCoveredServiceIds(result.coveredServiceIds ?? []);
      setCouponInput(result.coupon.code);
      setPayments([]);
    } catch {
      setCouponError("Error al validar el cupón");
    } finally {
      setCouponLoading(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setDiscountAmount(0);
    setTokenId(null);
    setCoveredServiceIds([]);
    setCouponInput("");
    setCouponError(null);
    setPayments([]);
  };

  // ---- Finalizar ----
  const buildFinalizePayload = (finalPayments: PaymentItem[]) => {
    const paidSum = finalPayments.reduce((acc, p) => acc + p.amount, 0);
    return {
      isSplitPayment: true,
      payments: finalPayments,
      totalRequested: aCobrar,
      saleTotal: effectiveTotal,
      anticipado: anticipoAplicado,
      totalProcessed: paidSum,
      couponId: appliedCoupon?.id || null,
      couponCode: appliedCoupon?.code || null,
      tokenId,
      discountAmount,
      promotionDiscount: promoDiscount,
      originalTotal: total,
      coveredServiceIds,
    };
  };

  // ---- Terminal MP handlers ----
  const revisarIntent = async (manual: boolean) => {
    const intentId = currentIntentIdRef.current;
    if (!intentId || !business?.id) return;
    // Candado contra carreras: evita que setInterval y "Volver a consultar"
    // procesen el mismo FINISHED en paralelo y dupliquen el pago con tarjeta.
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;

    if (manual) setReconsultando(true);

    const rendirse = (mensaje: string) => {
      stopPolling();
      setTerminalAviso(null);
      setTerminalError(mensaje);
      setTerminalStatus("rejected");
    };

    try {
      const activeTermId = terminalEnCursoRef.current || selectedTerminalId;
      const pollRes = await fetch(
        `/api/mp/payment-intent/${encodeURIComponent(intentId)}?businessId=${encodeURIComponent(
          business.id
        )}&terminalId=${encodeURIComponent(activeTermId)}`
      );

      if (!pollRes.ok) {
        fallosRef.current += 1;

        if (pollRes.status === 401 || pollRes.status === 403) {
          rendirse(
            "Se cerró tu sesión mientras cobrabas. Revisa en la terminal si el cobro pasó ANTES de volver a cobrar."
          );
          return;
        }

        if (fallosRef.current >= MAX_FALLOS) {
          rendirse(
            'Llevamos un minuto sin poder consultar la terminal. Revisa la maquinita y usa "Volver a consultar" antes de registrar a mano.'
          );
          return;
        }

        setTerminalAviso("Sin respuesta de MercadoPago, reintentando...");
        return;
      }

      const pollData = await pollRes.json();
      const state: string | undefined = pollData?.state;

      if (!state) {
        fallosRef.current += 1;
        if (fallosRef.current >= MAX_FALLOS) {
          rendirse(
            "MercadoPago devolvió una respuesta incompleta. Revisa la terminal antes de reintentar."
          );
          return;
        }
        setTerminalAviso("Respuesta incompleta de MercadoPago, reintentando...");
        return;
      }

      fallosRef.current = 0;
      setTerminalAviso(null);

      if (
        inicioRef.current &&
        Date.now() - inicioRef.current > TOPE_TOTAL_MS &&
        (state === "OPEN" || state === "ON_TERMINAL")
      ) {
        await cancelStuckIntent(intentId);
        currentIntentIdRef.current = null;
        rendirse(
          "El cobro llevaba demasiado tiempo sin avanzar y se canceló. Verifica la terminal y vuelve a intentar."
        );
        return;
      }

      if (state === "OPEN") {
        openPollsRef.current += 1;
        if (openPollsRef.current >= MAX_OPEN_POLLS) {
          stopPolling();
          await cancelStuckIntent(intentId);
          currentIntentIdRef.current = null;
          setTerminalError(
            "La terminal no respondió en 90 segundos. Despierta su pantalla, revisa que tenga internet y esté en modo PDV, y vuelve a intentar."
          );
          setTerminalStatus("rejected");
          return;
        }
        setTerminalStatus("connecting");
      } else if (state === "ON_TERMINAL") {
        openPollsRef.current = 0;
        setTerminalStatus("waiting");
      } else if (state === "PROCESSING") {
        setTerminalStatus("processing");
      } else if (state === "FINISHED") {
        // Guard extra: si el intent ya se limpió, no duplicar
        if (currentIntentIdRef.current !== intentId) return;
        currentIntentIdRef.current = null;
        stopPolling();

        const chargeAmount = montoEnCursoRef.current;
        setTerminalMpFee(pollData.mpFee ?? null);
        setPayments((prev) => [
          ...prev,
          {
            method: "CARD",
            amount: chargeAmount,
            received: chargeAmount,
            change: 0,
            terminalId: activeTermId || null,
            mpPaymentId: pollData.paymentId ?? null,
            mpFee: pollData.mpFee ?? null,
            mpNetReceived: pollData.netReceived ?? null,
            mpTaxes: pollData.taxes ?? null,
            mpReleaseDate: pollData.releaseDate ?? null,
          },
        ]);
        setAmountReceived("");

        if (cubreTodoRef.current) {
          setTerminalStatus("approved");
        } else {
          setTerminalStatus("idle");
          toast.success(
            `Tarjeta aprobada: $${chargeAmount.toFixed(2)}. Falta cobrar el resto.`
          );
        }
      } else if (state === "CANCELED") {
        stopPolling();
        currentIntentIdRef.current = null;
        setTerminalStatus("cancelled");
      } else if (state === "ERROR") {
        stopPolling();
        currentIntentIdRef.current = null;
        setTerminalError(
          pollData.rejected
            ? `Tarjeta rechazada${
                pollData.statusDetail ? ` (${pollData.statusDetail})` : ""
              }. No se cobró nada — intenta de nuevo u otra tarjeta.`
            : pollData.statusDetail || "Error en la terminal"
        );
        setTerminalStatus("rejected");
      } else {
        setTerminalAviso(`Estado no reconocido de la terminal: ${state}`);
      }
    } catch {
      fallosRef.current += 1;
      if (fallosRef.current >= MAX_FALLOS) {
        rendirse(
          "Se perdió la conexión con internet durante el cobro. Revisa la terminal antes de reintentar."
        );
        return;
      }
      setTerminalAviso("Sin internet, reintentando...");
    } finally {
      pollInFlightRef.current = false;
      if (manual) setReconsultando(false);
    }
  };

  const handleChargeOnTerminal = async () => {
    if (isTerminalActive) return;
    if (!selectedTerminalId || !business?.id) return;
    const terminal = terminals.find((t) => t.id === selectedTerminalId);
    if (!terminal) return;

    const balanceAtStart = balanceRemaining;
    const chargeAmount = hasValidEntered
      ? Math.min(enteredNum, balanceAtStart)
      : balanceAtStart;
    if (chargeAmount <= 0) return;

    const fullyPays = chargeAmount >= balanceAtStart - 0.001;

    setTerminalStatus("creating");
    setTerminalError(null);
    setTerminalAviso(null);
    fallosRef.current = 0;
    stopPolling();

    try {
      const res = await fetch("/api/mp/payment-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Math.round(chargeAmount * 100) / 100,
          posId: terminal.posId,
          businessId: business.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error al crear cobro");

      currentIntentIdRef.current = data.intentId;
      terminalEnCursoRef.current = terminal.id;
      openPollsRef.current = 0;
      setTerminalStatus("connecting");

      inicioRef.current = Date.now();
      setSegundosEsperando(0);
      montoEnCursoRef.current = chargeAmount;
      cubreTodoRef.current = fullyPays;

      pollRef.current = setInterval(() => {
        revisarIntent(false);
      }, POLL_MS);
    } catch (e: any) {
      setTerminalError(e.message || "Error al conectar con la terminal");
      setTerminalStatus("rejected");
    }
  };

  const handleCancelTerminal = async () => {
    const intentId = currentIntentIdRef.current;
    const terminal = terminals.find(
      (t) => t.id === (terminalEnCursoRef.current || selectedTerminalId)
    );

    if (business?.id && terminal && intentId) {
      try {
        const res = await fetch("/api/mp/payment-intent", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ posId: terminal.posId, businessId: business.id, intentId }),
        });

        if (res.status === 409) {
          setTerminalError(
            "El cobro ya está en la terminal. Cancélalo directamente en el dispositivo físico."
          );
          return;
        }
      } catch {
        // caemos a cancelación local
      }
    }

    stopPolling();
    setTerminalStatus("cancelled");
    currentIntentIdRef.current = null;
  };

  // Cancela un intent atascado en OPEN (terminal dormida) y reenvía de inmediato en 1 toque.
  const handleResendTerminal = async () => {
    const intentId = currentIntentIdRef.current;
    stopPolling();
    if (intentId) {
      await cancelStuckIntent(intentId);
      currentIntentIdRef.current = null;
    }
    setTerminalStatus("idle");
    // Reenviar inmediatamente
    setTimeout(() => {
      handleChargeOnTerminal();
    }, 100);
  };

  // Cierre seguro del modal (bloquea cierre si la terminal ya está cobrando)
  const handleSafeClose = async () => {
    if (isTerminalActive) {
      toast.warning(
        "Hay un cobro en curso en la terminal. Usa «Cancelar cobro» antes de cerrar."
      );
      return;
    }
    if (currentIntentIdRef.current) {
      await cancelStuckIntent(currentIntentIdRef.current);
      currentIntentIdRef.current = null;
    }
    onClose();
  };

  // ---- Payment handlers (1 toque para pago completo en efectivo/transfe/tarjeta manual) ----
  const handleCashOrManualAction = () => {
    if (balanceRemaining <= 0) return;

    const receivedNum = resolvedAmount;
    if (!Number.isFinite(receivedNum) || receivedNum <= 0) return;

    const appliedAmount = Math.min(receivedNum, balanceRemaining);
    const changeAmount =
      paymentMethod === "CASH" && receivedNum > balanceRemaining
        ? Math.round((receivedNum - balanceRemaining) * 100) / 100
        : 0;

    const newPayment: PaymentItem = {
      method: paymentMethod,
      amount: appliedAmount,
      received: receivedNum,
      change: changeAmount,
    };

    const nextPayments = [...payments, newPayment];
    const nextTotalPaid = nextPayments.reduce((acc, p) => acc + p.amount, 0);

    // Si este pago ya cubre todo el saldo, finalizamos en 1 solo toque (sin obligar a un segundo clic)
    if (nextTotalPaid >= aCobrar - 0.001) {
      setPayments(nextPayments);
      setAmountReceived("");
      onFinalize(buildFinalizePayload(nextPayments));
      return;
    }

    // Pago parcial: lo agregamos a la lista y pedimos el resto
    setPayments(nextPayments);
    setAmountReceived("");
    toast.info(`Abono registrado ($${appliedAmount.toLocaleString()}). Falta cobrar el resto.`);
  };

  const handleRemovePayment = (index: number) => {
    const p = payments[index];
    if (p.mpPaymentId) return;
    setPayments(payments.filter((_, i) => i !== index));
  };

  const isConfirmDisabled = totalPaid < aCobrar || isTerminalActive;

  const handleConfirm = () => {
    if (isConfirmDisabled) return;
    onFinalize(buildFinalizePayload(payments));
  };

  // Auto-finaliza tras aprobarse tarjeta en terminal
  useEffect(() => {
    if (terminalStatus !== "approved" || autoFinalizedRef.current) return;
    if (totalPaid < aCobrar - 0.001) return;
    autoFinalizedRef.current = true;
    const t = setTimeout(() => handleConfirm(), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminalStatus, totalPaid, aCobrar]);

  const methodLabel =
    paymentMethod === "CASH"
      ? "Efectivo"
      : paymentMethod === "TRANSFER"
      ? "Transferencia"
      : "Tarjeta";

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleSafeClose}
        preventClose={isTerminalActive}
        className="max-w-lg sm:max-h-[92svh] overflow-hidden p-0 shadow-2xl"
        size="lg"
        mobileVariant="fullscreen"
        showCloseButton={true}
      >
        <div className="flex flex-col h-full min-h-0 bg-gray-100 dark:bg-gray-950">
          {/* ── Header Total (blanco flotante con sombra hacia el cuerpo gris) ── */}
          <div className="flex-none px-5 py-4 pr-14 sm:px-6 sm:py-5 border-b border-gray-200 dark:border-gray-800 text-center bg-white dark:bg-gray-900 shadow-[0_2px_10px_rgba(15,23,42,0.07)] z-10">
            {promoDiscount > 0 || appliedCoupon ? (
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-xs text-gray-400 dark:text-gray-500 line-through">
                  ${total.toLocaleString()}
                </span>
                {promoDiscount > 0 && (
                  <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Promociones · -${promoDiscount.toLocaleString()}
                  </span>
                )}
                {appliedCoupon && (
                  <span className="text-xs font-semibold text-green-600 dark:text-green-400">
                    {appliedCoupon.category === "COURTESY"
                      ? "Cortesía"
                      : appliedCoupon.type === "PERCENTAGE"
                      ? `${appliedCoupon.value}% off`
                      : "Descuento"}{" "}
                    · -${discountAmount.toLocaleString()}
                  </span>
                )}
                <span className="text-4xl sm:text-5xl font-black text-gray-900 dark:text-white tracking-tight tabular-nums mt-0.5">
                  ${aCobrar.toLocaleString()}
                </span>
                {anticipoAplicado > 0 && (
                  <span className="mt-0.5 text-xs font-medium text-success-600 dark:text-success-400">
                    Anticipo ${anticipoAplicado.toLocaleString()} · total ${effectiveTotal.toLocaleString()}
                  </span>
                )}
              </div>
            ) : (
              <>
                <span className="text-gray-500 font-semibold text-[11px] uppercase tracking-wider block">
                  {anticipoAplicado > 0 ? "Saldo por Cobrar" : "Total a Pagar"}
                </span>
                <span className="text-4xl sm:text-5xl font-black text-gray-900 dark:text-white tracking-tight tabular-nums block">
                  ${aCobrar.toLocaleString()}
                </span>
                {anticipoAplicado > 0 && (
                  <span className="mt-0.5 block text-xs font-medium text-success-600 dark:text-success-400">
                    Ya dejó ${anticipoAplicado.toLocaleString()} de anticipo · servicio ${effectiveTotal.toLocaleString()}
                  </span>
                )}
              </>
            )}
          </div>

          {/* ── Cuerpo con scroll propio sobre fondo gris claro ── */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4 bg-gray-100 dark:bg-gray-950">
            {/* Promociones aplicadas */}
            {promotionResult && promotionResult.applied.length > 0 && (
              <div className="p-3 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  Promociones automáticas
                </div>
                {promotionResult.applied.map((a) => (
                  <div key={a.promotionId} className="flex items-center justify-between text-sm">
                    <div>
                      <p className="font-semibold text-purple-800 dark:text-purple-300">
                        {a.promotionName}
                      </p>
                      <p className="text-xs text-purple-600 dark:text-purple-400">{a.detail}</p>
                    </div>
                    <span className="font-bold text-purple-700 dark:text-purple-400 shrink-0 ml-2">
                      -${a.discountAmount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* ── Pagos ya agregados (pagos mixtos) ── */}
            {payments.length > 0 && (
              <div className="space-y-2.5">
                <Label className="block text-xs font-bold uppercase tracking-wider text-gray-500">
                  Pagos registrados
                </Label>
                <div className="space-y-2">
                  {payments.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between items-center p-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-lg">
                          {p.method === "CASH" ? "💵" : p.method === "CARD" ? "💳" : "🏦"}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold dark:text-white truncate">
                            {p.method === "CASH"
                              ? "Efectivo"
                              : p.method === "CARD"
                              ? "Tarjeta"
                              : "Transferencia"}
                            {p.mpPaymentId && (
                              <span className="ml-1 text-xs text-blue-500 font-normal">
                                · Terminal MP
                              </span>
                            )}
                          </p>
                          {p.change > 0 && (
                            <p className="text-xs text-brand-500">
                              Recibido: ${p.received} (Cambio: ${p.change})
                            </p>
                          )}
                          {p.mpFee != null && p.mpFee > 0 && (
                            <p className="text-xs text-orange-500">
                              Comisión MP: -${p.mpFee.toFixed(2)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-black text-gray-900 dark:text-white tabular-nums">
                          ${p.amount.toLocaleString()}
                        </span>
                        {!p.mpPaymentId && (
                          <button
                            type="button"
                            aria-label="Quitar pago"
                            onClick={() => handleRemovePayment(idx)}
                            className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {balanceRemaining > 0 ? (
                  <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 dark:bg-orange-900/20 dark:border-orange-500/30 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-orange-700 dark:text-orange-400">
                      Restante por pagar
                    </span>
                    <span className="text-xl font-black text-orange-800 dark:text-orange-400 tabular-nums">
                      ${balanceRemaining.toLocaleString()}
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-green-50 border border-green-200 dark:bg-green-900/20 dark:border-green-500/30 text-center">
                    <span className="text-base font-black text-green-700 dark:text-green-400">
                      ✅ Total cubierto
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* ── Método de pago y monto ── */}
            {balanceRemaining > 0 && (
              <div className="space-y-4">
                <div>
                  <Label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                    Método de pago
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["CASH", "CARD", "TRANSFER"] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => {
                          setPaymentMethod(m);
                          setAmountReceived("");
                          if (m !== "CARD") {
                            setTerminalStatus("idle");
                            setTerminalError(null);
                            stopPolling();
                          }
                        }}
                        disabled={isTerminalActive}
                        className={`min-h-12 py-2.5 px-2 rounded-xl border-2 font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 transition-all text-xs sm:text-sm ${
                          paymentMethod === m
                            ? m === "CASH"
                              ? "border-gray-900 bg-gray-900 text-white dark:border-brand-500 dark:bg-brand-500"
                              : "border-blue-600 bg-blue-600 text-white"
                            : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800"
                        } ${isTerminalActive ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        <span className="text-base leading-none">
                          {m === "CASH" ? "💵" : m === "CARD" ? "💳" : "🏦"}
                        </span>
                        <span>
                          {m === "CASH" ? "Efectivo" : m === "CARD" ? "Tarjeta" : "Transf."}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Estado activo de la Terminal MP */}
                {cardUsesTerminal && (isTerminalActive || terminalStatus === "approved") ? (
                  <div className="space-y-3">
                    {terminalStatus === "creating" && (
                      <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 flex items-center gap-3 text-sm text-blue-800 dark:text-blue-200">
                        <Loader2 className="w-5 h-5 animate-spin shrink-0 text-blue-600" />
                        <span className="font-semibold">Enviando cobro a la terminal...</span>
                      </div>
                    )}

                    {terminalStatus === "connecting" && (
                      <>
                        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 flex items-start gap-3 text-sm text-blue-800 dark:text-blue-200">
                          <Loader2 className="w-5 h-5 animate-spin shrink-0 text-blue-600 mt-0.5" />
                          <div>
                            <p className="font-bold">
                              Despertando la terminal…{" "}
                              <span className="tabular-nums font-normal opacity-80">
                                {segundosEsperando}s
                              </span>
                            </p>
                            <p className="text-xs opacity-80 mt-0.5">
                              Esperando confirmación de la maquinita (máx. 90 s).
                            </p>
                          </div>
                        </div>

                        {/* Aviso accionable cuando la terminal está dormida (>8s en OPEN) */}
                        {segundosEsperando >= 8 && (
                          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                            <Smartphone className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                            <div>
                              <p className="font-bold">¿La terminal tiene la pantalla apagada?</p>
                              <p className="mt-0.5 opacity-90">
                                Toca su pantalla o presiona brevemente el botón de encendido para
                                despertarla. Si no aparece el monto en unos segundos, usa{" "}
                                <strong>Cancelar y reenviar</strong>.
                              </p>
                            </div>
                          </div>
                        )}

                        <TerminalAvisoBox aviso={terminalAviso} />
                        {terminalError && (
                          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
                            <XCircle className="w-4 h-4 shrink-0" />
                            {terminalError}
                          </div>
                        )}
                        <TerminalBotones
                          onCancelar={handleCancelTerminal}
                          onReconsultar={() => revisarIntent(true)}
                          onReenviar={handleResendTerminal}
                          reconsultando={reconsultando}
                          showResend={segundosEsperando >= 8}
                        />
                      </>
                    )}

                    {terminalStatus === "waiting" && (
                      <>
                        <div className="p-4 rounded-xl bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 flex items-center gap-3 text-sm text-yellow-800 dark:text-yellow-200">
                          <Loader2 className="w-5 h-5 animate-spin shrink-0 text-yellow-600" />
                          <div>
                            <p className="font-bold">
                              Esperando tarjeta en terminal{" "}
                              <span className="tabular-nums font-normal opacity-75">
                                {segundosEsperando}s
                              </span>
                            </p>
                            <p className="text-xs opacity-75">
                              El cliente debe acercar o insertar su tarjeta
                            </p>
                          </div>
                        </div>
                        <TerminalAvisoBox aviso={terminalAviso} />
                        {terminalError && (
                          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
                            <XCircle className="w-4 h-4 shrink-0" />
                            {terminalError}
                          </div>
                        )}
                        <TerminalBotones
                          onCancelar={handleCancelTerminal}
                          onReconsultar={() => revisarIntent(true)}
                          reconsultando={reconsultando}
                        />
                      </>
                    )}

                    {terminalStatus === "processing" && (
                      <>
                        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 flex items-center gap-3 text-sm text-blue-800 dark:text-blue-200">
                          <Loader2 className="w-5 h-5 animate-spin shrink-0 text-blue-600" />
                          <div>
                            <p className="font-bold">
                              Procesando pago…{" "}
                              <span className="tabular-nums font-normal opacity-75">
                                {segundosEsperando}s
                              </span>
                            </p>
                            <p className="text-xs opacity-75">No retires la tarjeta</p>
                          </div>
                        </div>
                        <TerminalAvisoBox aviso={terminalAviso} />
                      </>
                    )}

                    {terminalStatus === "approved" && (
                      <div className="p-4 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-sm">
                        <div className="flex items-center gap-2 text-green-800 dark:text-green-300 font-bold mb-1">
                          <CheckCircle className="w-4 h-4" />
                          Pago aprobado en terminal
                        </div>
                        {terminalMpFee != null && terminalMpFee > 0 && (
                          <p className="text-xs text-orange-600 dark:text-orange-400">
                            Comisión MP: -${terminalMpFee.toFixed(2)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Error previo de tarjeta */}
                    {cardUsesTerminal &&
                      (terminalStatus === "rejected" || terminalStatus === "cancelled") && (
                        <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
                          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            {terminalStatus === "cancelled"
                              ? "Cobro cancelado"
                              : terminalError || "Pago rechazado en terminal"}
                          </span>
                        </div>
                      )}

                    {/* Monto (vacío = cobra el total en 1 toque; escribir menos = pago parcial) */}
                    <div>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                          {paymentMethod === "CASH"
                            ? "Efectivo recibido (opcional)"
                            : "Monto parcial (opcional)"}
                        </label>
                        <span className="text-[11px] text-gray-400">
                          Vacío = ${balanceRemaining.toLocaleString()}
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-lg">
                          $
                        </span>
                        <InputField
                          type="number"
                          inputMode="decimal"
                          value={amountReceived}
                          onChange={(e) => setAmountReceived(e.target.value)}
                          className="w-full h-12 pl-9 pr-4 text-xl font-bold border-2 border-gray-200 dark:border-gray-700 rounded-xl focus:border-brand-500 outline-none dark:bg-gray-800 dark:text-white"
                          placeholder={balanceRemaining.toFixed(2)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              cardUsesTerminal
                                ? handleChargeOnTerminal()
                                : handleCashOrManualAction();
                            }
                          }}
                        />
                      </div>

                      {/* Atajos rápidos de efectivo (1 toque) */}
                      {paymentMethod === "CASH" && (
                        <div className="flex flex-wrap gap-2 mt-2.5">
                          <button
                            type="button"
                            onClick={() => setAmountReceived("")}
                            className={`min-h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
                              amountReceived === ""
                                ? "border-gray-900 bg-gray-900 text-white dark:border-brand-500 dark:bg-brand-500"
                                : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800"
                            }`}
                          >
                            Exacto (${balanceRemaining.toLocaleString()})
                          </button>
                          {cashQuickOptions.map((bill) => (
                            <button
                              type="button"
                              key={bill}
                              onClick={() => setAmountReceived(String(bill))}
                              className={`min-h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
                                Number(amountReceived) === bill
                                  ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
                                  : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800"
                              }`}
                            >
                              ${bill}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Cambio a entregar */}
                    {paymentMethod === "CASH" && changeAmountDynamic > 0 && (
                      <div className="p-3.5 rounded-xl flex justify-between items-center bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800">
                        <span className="text-green-700 dark:text-green-400 font-bold text-xs uppercase">
                          Cambio a entregar
                        </span>
                        <span className="text-2xl font-black text-green-700 dark:text-green-400 tabular-nums">
                          ${changeAmountDynamic.toLocaleString()}
                        </span>
                      </div>
                    )}

                    {/* Selector y estado de terminal (funciona para 1 o más terminales) */}
                    {cardUsesTerminal && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                            {terminals.length > 1 ? "Terminal" : "Terminal asignada"}
                          </label>
                          {modesLoading && (
                            <span className="text-[11px] text-gray-400 flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin" /> Revisando modo...
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {terminals.map((t) => {
                            const mode = terminalModes[String(t.posId || "").trim()];
                            const isStandalone = !modesLoading && mode !== "PDV";
                            const isSelected = selectedTerminalId === t.id;
                            return (
                              <button
                                type="button"
                                key={t.id}
                                onClick={() => setSelectedTerminalId(t.id)}
                                className={`min-h-12 px-3 py-2.5 rounded-xl border-2 flex items-center justify-between gap-2 transition-all text-left ${
                                  isStandalone
                                    ? isSelected
                                      ? "border-orange-500 bg-orange-50 dark:bg-orange-900/20 text-orange-800 dark:text-orange-300"
                                      : "border-orange-200 bg-orange-50/50 dark:border-orange-900/50 text-orange-700 dark:text-orange-400"
                                    : isSelected
                                    ? "border-brand-500 bg-brand-50/40 dark:bg-brand-900/15 text-gray-900 dark:text-white"
                                    : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300"
                                }`}
                              >
                                <span className="text-sm font-bold truncate">{t.name}</span>
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                                    modesLoading
                                      ? "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
                                      : isStandalone
                                      ? "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                                      : "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300"
                                  }`}
                                >
                                  {modesLoading
                                    ? "..."
                                    : isStandalone
                                    ? "Standalone"
                                    : "Modo PDV"}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {selectedTerminalIsStandalone && selectedTerminal && (
                          <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 dark:bg-orange-900/20 dark:border-orange-800 text-xs sm:text-sm space-y-2">
                            <div className="flex items-center gap-2 text-orange-800 dark:text-orange-300 font-bold">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              Terminal en modo Standalone (no integrada)
                            </div>
                            <p className="text-orange-700 dark:text-orange-400">
                              El cobro automático no llegará hasta pasarla a{" "}
                              <strong>Modo PDV</strong> y reiniciarla.
                            </p>
                            <button
                              type="button"
                              onClick={() => setTerminalToConfigure(selectedTerminal)}
                              className="min-h-10 text-orange-700 dark:text-orange-300 font-bold underline text-left"
                            >
                              Activar modo PDV ahora →
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── Cupón colapsable (no satura la pantalla de cobro) ── */}
            <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
              {appliedCoupon ? (
                <div className="flex items-center justify-between p-3 rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-green-800 dark:text-green-300 truncate">
                        {appliedCoupon.code}
                      </p>
                      <p className="text-xs text-green-600 dark:text-green-400 truncate">
                        {appliedCoupon.name} · -${discountAmount.toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Quitar cupón"
                    onClick={removeCoupon}
                    className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-green-100 dark:hover:bg-green-800 text-green-600 dark:text-green-400 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    disabled={isTerminalActive}
                    onClick={() => setShowCouponSection((v) => !v)}
                    className="min-h-11 w-full flex items-center justify-between px-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-brand-500" />
                      ¿Aplicar cupón de descuento?
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        showCouponSection ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showCouponSection && (
                    <div className="mt-2.5 space-y-2">
                      <div className="relative">
                        <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => {
                            setCouponInput(e.target.value.toUpperCase());
                            setCouponError(null);
                          }}
                          onKeyDown={(e) => e.key === "Enter" && applyCoupon(couponInput)}
                          placeholder="Código del cupón"
                          className="w-full h-11 pl-9 pr-3 text-sm font-mono border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-400"
                        />
                      </div>
                      <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                        <button
                          type="button"
                          onClick={() => applyCoupon(couponInput)}
                          disabled={couponLoading || !couponInput.trim()}
                          className="min-h-11 px-4 text-sm font-bold rounded-xl border-2 border-brand-500 text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 disabled:opacity-40 transition-colors flex items-center justify-center gap-1.5"
                        >
                          {couponLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            "Aplicar cupón"
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label="Buscar cupones"
                          onClick={() => setShowSearch(true)}
                          className="w-11 h-11 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center"
                          title="Buscar cupones genéricos"
                        >
                          <Search className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Escanear QR"
                          onClick={() => setShowQR(true)}
                          className="w-11 h-11 rounded-xl border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center"
                          title="Escanear código QR"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                      </div>
                      {couponError && (
                        <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {couponError}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ── Footer sticky (blanco con sombra hacia arriba) ── */}
          <div className="flex-none p-4 sm:p-5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_-4px_14px_rgba(15,23,42,0.09)] flex gap-3 z-10">
            {terminalStatus === "approved" ? (
              <div className="flex-1 min-h-12 flex items-center justify-center gap-2 rounded-xl bg-green-600 text-white font-bold">
                <Loader2 className="w-5 h-5 animate-spin" />
                Guardando venta...
              </div>
            ) : (
              <>
                <Button
                  onClick={handleSafeClose}
                  variant="outline"
                  disabled={isTerminalActive}
                  className="min-h-12 px-5 text-gray-600 dark:text-gray-300 font-bold rounded-xl"
                >
                  Cancelar
                </Button>

                {balanceRemaining <= 0 ? (
                  <Button
                    onClick={handleConfirm}
                    disabled={isConfirmDisabled}
                    className="flex-1 min-h-12 text-white font-bold rounded-xl shadow-lg bg-gray-900 hover:bg-gray-800 dark:bg-brand-500"
                  >
                    Confirmar Pago
                  </Button>
                ) : cardUsesTerminal ? (
                  <button
                    type="button"
                    onClick={handleChargeOnTerminal}
                    disabled={
                      isTerminalActive || !selectedTerminalId || balanceRemaining <= 0
                    }
                    className="flex-1 min-h-12 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center gap-2 transition-colors text-sm sm:text-base"
                  >
                    {isTerminalActive ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Cobrando en terminal…
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-4 h-4" />
                        Cobrar ${chargeAmountPreview.toLocaleString()} en Terminal
                      </>
                    )}
                  </button>
                ) : (
                  <Button
                    onClick={handleCashOrManualAction}
                    className="flex-1 min-h-12 font-bold text-sm sm:text-base shadow-lg"
                    disabled={balanceRemaining <= 0 || resolvedAmount <= 0}
                  >
                    {isPartialAmount
                      ? `Abonar $${resolvedAmount.toLocaleString()}`
                      : `Cobrar $${balanceRemaining.toLocaleString()} (${methodLabel})`}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </Modal>

      <QRScannerModal
        isOpen={showQR}
        onClose={() => setShowQR(false)}
        onDetect={(code) => {
          setCouponInput(code);
          applyCoupon(code);
        }}
      />
      <CouponSearchModal
        isOpen={showSearch}
        onClose={() => setShowSearch(false)}
        onSelect={(code) => applyCoupon(code)}
        subtotal={subtotalAfterPromo}
      />

      {/* Modal activar modo PDV vía API */}
      <Modal
        isOpen={!!terminalToConfigure}
        onClose={() => setTerminalToConfigure(null)}
        className="max-w-sm"
      >
        <div className="p-6 text-center">
          <div className="w-16 h-16 bg-orange-100 text-orange-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
            Terminal en modo Standalone
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
            La terminal <strong>{terminalToConfigure?.name}</strong> está en modo independiente.
            Haz clic abajo para cambiarla a modo Integrado (PDV).
            <br />
            <br />
            <span className="text-orange-600 font-bold dark:text-orange-400">¡Importante!</span>{" "}
            Después de activarla, <strong>reinicia físicamente la terminal</strong> antes de
            cobrar.
          </p>
          <div className="flex flex-col gap-3">
            <Button
              onClick={async () => {
                if (!terminalToConfigure) return;
                setConfiguringMode(true);
                try {
                  const r = await changeMpDeviceMode(terminalToConfigure.posId, "PDV");
                  if (r.isManualRequired) {
                    setManualConfigTerminal(terminalToConfigure);
                    setTerminalToConfigure(null);
                  } else if (r.error) {
                    toast.error(r.error);
                  } else {
                    toast.success(
                      "Terminal configurada correctamente. ¡Por favor REINÍCIALA ahora!"
                    );
                    setTerminalModes((prev) => ({
                      ...prev,
                      [String(terminalToConfigure.posId).trim()]: "PDV",
                    }));
                    setSelectedTerminalId(terminalToConfigure.id);
                    setTerminalToConfigure(null);
                  }
                } catch {
                  toast.error("Error al configurar terminal");
                } finally {
                  setConfiguringMode(false);
                }
              }}
              disabled={configuringMode}
              className="w-full min-h-12 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl"
            >
              {configuringMode ? (
                <Loader2 className="w-5 h-5 animate-spin mx-auto" />
              ) : (
                "Vincular Terminal Ahora"
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => setTerminalToConfigure(null)}
              disabled={configuringMode}
              className="w-full min-h-11 rounded-xl"
            >
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal instrucciones manuales (antes faltaba el JSX!) */}
      <Modal
        isOpen={!!manualConfigTerminal}
        onClose={() => setManualConfigTerminal(null)}
        title="Configurar modo PDV en la terminal"
        className="max-w-sm"
      >
        <div className="p-5 space-y-4 text-sm text-gray-600 dark:text-gray-300">
          <p>
            El modelo de la terminal <strong>{manualConfigTerminal?.name}</strong> requiere
            activar el modo integrado directamente desde el dispositivo físico:
          </p>
          <ol className="list-decimal list-inside space-y-2 text-gray-700 dark:text-gray-200">
            <li>En la terminal, abre <strong>Más opciones / Configuración</strong>.</li>
            <li>Entra a <strong>Modo de operación</strong> y selecciona <strong>Integrado (PDV)</strong>.</li>
            <li><strong>Reinicia la terminal</strong> (apágala y vuelve a encenderla).</li>
            <li>Mantenla conectada a corriente o con pantalla activa al cobrar.</li>
          </ol>
          <Button
            className="w-full min-h-11"
            onClick={() => setManualConfigTerminal(null)}
          >
            Entendido
          </Button>
        </div>
      </Modal>
    </>
  );
};
