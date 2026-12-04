/**
 * Utilidades compartidas para enlaces asistidos de WhatsApp (wa.me) sin costo API.
 * Soporta normalización MX (+52) y plantillas de recordatorio de retoque y ticket digital.
 */

const COUNTRY_DIAL: Record<string, string> = {
  MX: "52",
  US: "1",
  CO: "57",
  AR: "54",
  CL: "56",
  PE: "51",
  ES: "34",
};

/** Limpia un número telefónico y antepone lada del país si viene a 10 dígitos (MX por defecto). */
export function normalizeWhatsAppPhone(
  phone: string | null | undefined,
  countryCode: string = "MX"
): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  const dial = COUNTRY_DIAL[(countryCode || "MX").toUpperCase()] || "52";
  if (digits.length === 10) {
    return `${dial}${digits}`;
  }
  return digits;
}

/** Construye URL oficial de wa.me con mensaje codificado. Si no hay teléfono, abre selector de contacto. */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string,
  countryCode: string = "MX"
): string {
  const normalized = normalizeWhatsAppPhone(phone, countryCode);
  const encoded = encodeURIComponent(message);
  if (!normalized) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export interface RetouchMessageParams {
  clientName: string;
  serviceName: string;
  daysSince: number;
  businessName: string;
  employeeName?: string | null;
  bookingUrl?: string | null;
}

/** Mensaje cercano y natural para invitar a la clienta a su retoque. */
export function buildRetouchMessage({
  clientName,
  serviceName,
  daysSince,
  businessName,
  employeeName,
  bookingUrl,
}: RetouchMessageParams): string {
  const firstName = (clientName || "").trim().split(/\s+/)[0] || "hola";
  const saludo = firstName.toLowerCase() === "hola" ? "¡Hola!" : `¡Hola ${firstName}!`;
  const firma = employeeName ? ` con ${employeeName.split(/\s+/)[0]}` : "";
  const tiempo =
    daysSince <= 1
      ? "ya casi es momento"
      : `ya pasaron ${daysSince} días desde tu último servicio de *${serviceName}*`;

  const base = `${saludo} ✨ Te escribimos de *${businessName || "tu salón"}*. ${
    daysSince <= 1
      ? `Ya casi es momento de tu retoque de *${serviceName}*`
      : `Vimos que ${tiempo}`
  }. ¿Te gustaría apartar tu lugar esta semana${firma}? 💅`;

  return bookingUrl ? `${base}\n\nPuedes elegir tu horario aquí 👉 ${bookingUrl}` : base;
}

export interface DigitalTicketItem {
  description: string;
  quantity?: number;
  price: number;
  couponCovered?: boolean;
}

export interface DigitalTicketParams {
  businessName: string;
  folio?: string | number | null;
  dateStr?: string | null;
  clientName?: string | null;
  employeeName?: string | null;
  items: DigitalTicketItem[];
  subtotal?: number | null;
  discount?: number | null;
  total: number;
  paymentMethod?: string | null;
  loyaltyUrl?: string | null;
}

const METHOD_NAMES: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia",
  MULTIPLE: "Múltiple",
  "MÚLTIPLE": "Múltiple",
};

const fmtMoney = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** Construye un ticket digital legible y limpio para enviar por WhatsApp. */
export function buildDigitalTicketMessage(params: DigitalTicketParams): string {
  const lines: string[] = [];
  lines.push(`🧾 *Comprobante de compra · ${params.businessName || "GlamOS"}*`);
  if (params.folio) lines.push(`Folio: *#${params.folio}*`);
  if (params.dateStr) lines.push(`Fecha: ${params.dateStr}`);
  if (params.clientName) lines.push(`Cliente: ${params.clientName}`);
  if (params.employeeName) lines.push(`Atendió: ${params.employeeName}`);
  lines.push("");
  lines.push("*Detalle:*");

  for (const item of params.items || []) {
    const qty = Number(item.quantity || 1);
    const qtyLabel = qty > 1 ? ` x${qty}` : "";
    const lineAmount = item.couponCovered ? "$0.00 (Cortesía)" : fmtMoney(Number(item.price || 0) * qty);
    lines.push(`• ${item.description}${qtyLabel} — ${lineAmount}`);
  }

  lines.push("");
  if (params.discount && params.discount > 0) {
    if (params.subtotal != null) {
      lines.push(`Subtotal: ${fmtMoney(params.subtotal)}`);
    }
    lines.push(`Descuento: -${fmtMoney(params.discount)}`);
  }
  lines.push(`*Total pagado: ${fmtMoney(params.total)}*`);
  if (params.paymentMethod) {
    const label = METHOD_NAMES[params.paymentMethod.toUpperCase()] || params.paymentMethod;
    lines.push(`Método de pago: ${label}`);
  }
  lines.push("");
  if (params.loyaltyUrl) {
    lines.push(`🎁 Consulta tus sellos, premios y próximas citas aquí:\n${params.loyaltyUrl}`);
    lines.push("");
  }
  lines.push("¡Gracias por tu preferencia! ✨");

  return lines.join("\n");
}
