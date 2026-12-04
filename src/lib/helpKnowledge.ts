/**
 * Base de conocimiento oficial de GlamOS.
 * Alimenta tanto el Centro de Ayuda (/ayuda) como el Asistente IA (/api/help/chat)
 * y sirve como motor instantáneo sin costo cuando GEMINI_API_KEY no está configurada.
 */

export type HelpCategory =
  | "Primeros pasos"
  | "Agenda y Citas"
  | "Cobros y Terminal MP"
  | "Socias y Dinero"
  | "WhatsApp y Lealtad"
  | "Configuración";

export interface HelpGuide {
  id: string;
  category: HelpCategory;
  title: string;
  summary: string;
  keywords: string[];
  steps: string[];
  actionLabel?: string;
  actionHref?: string;
}

export const HELP_CATEGORIES: HelpCategory[] = [
  "Primeros pasos",
  "Agenda y Citas",
  "Cobros y Terminal MP",
  "Socias y Dinero",
  "WhatsApp y Lealtad",
  "Configuración",
];

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: "arranque-salon",
    category: "Primeros pasos",
    title: "Cómo dejar listo tu salón el primer día",
    summary: "Pasos clave para arrancar en 15 minutos con tu equipo, servicios y horarios.",
    keywords: ["empezar", "inicio", "instalar", "nuevo", "primer", "configurar", "arranque"],
    steps: [
      "Entra a Personal → Empleados y agrega a tus especialistas (elige si son Empleada, Copropietaria o Renta silla).",
      "Entra a Catálogos → Servicios y da de alta tus categorías y servicios principales con precio y duración.",
      "Entra a Configuración para ajustar horario de apertura/cierre, colores de tu marca y terminales Mercado Pago.",
      "En tu celular abre tu dirección de GlamOS y toca 'Agregar a pantalla de inicio' para usarla como app.",
    ],
    actionLabel: "Ir a Configuración",
    actionHref: "/settings",
  },
  {
    id: "agendar-cita",
    category: "Agenda y Citas",
    title: "Cómo agendar una cita nueva en 3 toques",
    summary: "Crea citas desde celular o computadora con especialistas y servicios rápidos.",
    keywords: ["cita", "agenda", "agendar", "calendario", "nueva cita", "cliente", "horario"],
    steps: [
      "En Agenda (/calendar) toca cualquier hueco libre o pulsa el botón '+ Nueva Cita' (en celular también está en el botón + inferior).",
      "Elige la especialista en los chips superiores y busca o escribe el nombre/WhatsApp de la clienta.",
      "Toca los servicios en 'Acceso rápido' o ábrelos en el catálogo y pulsa Guardar.",
      "Para mover o cobrar una cita ya creada, simplemente tócala en la agenda.",
    ],
    actionLabel: "Ir a Agenda",
    actionHref: "/calendar",
  },
  {
    id: "terminal-dormida",
    category: "Cobros y Terminal MP",
    title: "Mi terminal Mercado Pago se quedó esperando o dormida",
    summary: "Qué hacer si el cobro se queda en 'Esperando en terminal' y cómo evitarlo.",
    keywords: ["terminal", "dormida", "mercado pago", "mp", "tarjeta", "no llega", "pdv", "standalone", "cobro"],
    steps: [
      "Despierta la pantalla física de la maquinita (toca el botón lateral o la pantalla) antes de pasar la tarjeta.",
      "Si pasaron más de 8 segundos y no apareció el monto, pulsa 'Cancelar y reenviar a la terminal' dentro del modal de cobro.",
      "Verifica en Configuración → Terminales que la terminal esté en Modo PDV (no Standalone).",
      "Tip diario: mantén la terminal conectada a corriente y con Wi-Fi siempre activo para evitar que entre en suspensión profunda.",
    ],
    actionLabel: "Ver Terminales MP",
    actionHref: "/settings",
  },
  {
    id: "cobro-anticipo-venta-rapida",
    category: "Cobros y Terminal MP",
    title: "Cómo cobrar anticipos, citas y ventas rápidas de mostrador",
    summary: "Cobro en 1 toque con efectivo, transferencia, tarjeta o pagos divididos.",
    keywords: ["cobrar", "anticipo", "efectivo", "transferencia", "venta rapida", "productos", "cupon", "ticket"],
    steps: [
      "Para cobrar una cita: tócala en la Agenda y pulsa 'Cobrar'. Puedes usar los chips rápidos de efectivo ($100, $200, $500, Exacto) o enviar a terminal MP.",
      "Si la clienta ya dejó anticipo, GlamOS lo descuenta automáticamente y solo te muestra el saldo restante.",
      "Para vender productos sin cita: usa el botón 'Venta Rápida' (arriba en PC o en el botón + del celular).",
      "Después de cobrar puedes imprimir en impresora térmica USB o enviar el ticket digital por WhatsApp en 1 toque.",
    ],
    actionLabel: "Ir a Historial de Ventas",
    actionHref: "/sales",
  },
  {
    id: "copropietarias-renta-silla",
    category: "Socias y Dinero",
    title: "Cómo llevar cuentas de Copropietarias y Renta por silla",
    summary: "Reparte gastos compartidos, fondo común y terminales individuales automáticamente.",
    keywords: ["socia", "socias", "copropietaria", "renta", "silla", "reparto", "gastos", "utilidad", "porcentaje"],
    steps: [
      "En Personal → Empleados edita cada perfil y selecciona 'Copropietaria' (deja el % vacío para partes iguales o escribe un % fijo) o 'Renta silla'.",
      "Si cada socia usa su propia terminal Mercado Pago, asígnale su nombre en Configuración → Terminales para que se preseleccione sola al cobrar.",
      "Cuando alguna pague un gasto del local de su bolsa, regístralo en Dinero → Gastos eligiendo 'Dueño' y seleccionando quién puso el dinero.",
      "Consulta el corte semanal, quincenal o mensual en Dinero → Socias / Renta para ver utilidad neta y cuánto debe aportar o reembolsar cada una.",
    ],
    actionLabel: "Ir a Socias / Renta",
    actionHref: "/dinero/reparto",
  },
  {
    id: "corte-caja-gastos",
    category: "Socias y Dinero",
    title: "Corte de caja diario y control de gastos",
    summary: "Cuadra el efectivo del cajón al final del día y registra egresos del local.",
    keywords: ["corte", "caja", "efectivo", "gasto", "gastos", "egreso", "dinero", "utilidad"],
    steps: [
      "Al cerrar el turno entra a Corte de Caja (/cashClose), cuenta el efectivo físico e ingrésalo para ver si hay sobrante o faltante.",
      "En Dinero → Gastos registra renta, luz, insumos o pagos con origen Caja, Banco o De mi bolsa (Dueño).",
      "En Dinero → Resumen revisa tus ingresos reales cobrados, gastos, nómina y utilidad del periodo.",
    ],
    actionLabel: "Ir a Corte de Caja",
    actionHref: "/cashClose",
  },
  {
    id: "retoques-whatsapp",
    category: "WhatsApp y Lealtad",
    title: "Cómo activar recordatorios de retoque por WhatsApp",
    summary: "Trae de regreso a tus clientas a los 15, 21 o 30 días sin costo.",
    keywords: ["retoque", "retoques", "whatsapp", "recordatorio", "clientas", "wa.me", "seguimiento"],
    steps: [
      "Entra a Catálogos → Servicios, abre los servicios que requieren mantenimiento (uñas, pestañas, tinte) y toca un chip en 'Recordatorio de retoque' (ej. 21 días).",
      "Abre Retoques (/retoques) desde el menú lateral para ver la lista de clientas pendientes (las que ya tienen cita futura se ocultan solas).",
      "Toca 'Avisar por WhatsApp' para abrir el mensaje listo (con enlace directo a tu agenda si la tienes activa) o 'Enviar automático' si activaste Meta Cloud API.",
    ],
    actionLabel: "Ir a Retoques",
    actionHref: "/retoques",
  },
  {
    id: "agenda-publica-qr",
    category: "WhatsApp y Lealtad",
    title: "Agenda pública sin usuario (/agendar) y Código QR",
    summary: "Deja que tus clientas aparten solas su cita desde Instagram o WhatsApp.",
    keywords: ["agendar", "publica", "qr", "enlace", "link", "instagram", "reservar", "checkout", "anticipo"],
    steps: [
      "Entra a Configuración → Agenda Pública y Kit QR.",
      "Elige tu modo: Solo solicitud (esperando confirmación), Flexible (la clienta elige pagar anticipo o solicitar) o Anticipo obligatorio con Mercado Pago.",
      "Elige si quieres el enlace general del salón o el link directo de una especialista específica, copia el enlace o descarga el QR en PNG para imprimirlo.",
    ],
    actionLabel: "Abrir Kit QR en Configuración",
    actionHref: "/settings",
  },
  {
    id: "tarjeta-sellos-lealtad",
    category: "WhatsApp y Lealtad",
    title: "Tarjeta de sellos y perfil sin contraseña (/c/<token>)",
    summary: "Premia visitas frecuentes con cupones automáticos canjeables en caja.",
    keywords: ["lealtad", "sellos", "tarjeta", "premio", "cupon", "puntos", "perfil"],
    steps: [
      "En Configuración → Tarjeta de Sellos y Lealtad define cuántos sellos se necesitan (ej. 5) y qué premio automático se genera (% descuento, $ fijo o cortesía).",
      "Cada vez que cobras una cita ligada a una clienta, GlamOS suma 1 sello automáticamente.",
      "Al completar la meta se crea un cupón real (PREMIO-XXXX) canjeable en caja y visible en su tarjeta personal.",
      "Puedes abrir o compartir la tarjeta desde Clientes (botón 'Tarjeta') o al enviar su ticket digital por WhatsApp.",
    ],
    actionLabel: "Ir a Clientes",
    actionHref: "/customers",
  },
  {
    id: "whatsapp-automatico-api",
    category: "Configuración",
    title: "WhatsApp Automático (GlamOS vs cuenta propia WABA)",
    summary: "Cómo activar recordatorios automáticos 24 h antes sin perder los botones wa.me.",
    keywords: ["meta", "cloud api", "waba", "automatico", "24h", "webhook", "plantilla", "confirmar"],
    steps: [
      "Entra a Configuración → WhatsApp Automático (Meta Cloud API).",
      "Elige entre: Asistido (wa.me gratis), Automático con GlamOS (sin trámites ante Meta) o Mi WhatsApp Business (capturando tu Phone Number ID y Access Token).",
      "Activa recordatorios 24 h antes y/o retoques automáticos. Si la clienta responde CONFIRMAR, su cita se confirma sola en tu agenda.",
    ],
    actionLabel: "Configurar WhatsApp",
    actionHref: "/settings",
  },
  {
    id: "permisos-impresora",
    category: "Configuración",
    title: "Permisos del equipo e impresora térmica de tickets",
    summary: "Controla qué ven las empleadas y cómo conectar tu impresora USB.",
    keywords: ["permisos", "rol", "empleada", "recepcion", "impresora", "ticket", "usb", "privacidad"],
    steps: [
      "En Personal → Permisos y Roles puedes decidir qué especialistas ven teléfonos de clientas o pueden crear citas.",
      "Para imprimir tickets físicos usa Google Chrome en PC/laptop, conecta tu impresora térmica USB y toca el ícono de impresora en la barra superior.",
      "En celular o sin impresora física, usa el botón verde 'Ticket WA' para mandar el comprobante digital por WhatsApp.",
    ],
    actionLabel: "Ir a Permisos",
    actionHref: "/permissions",
  },
];

export const QUICK_START_CHECKLIST = [
  { id: "staff", label: "Dar de alta a tu equipo en Personal (Empleada / Copropietaria / Renta silla)", href: "/employees" },
  { id: "services", label: "Cargar tus 10–15 servicios principales con precio, duración y días de retoque", href: "/services" },
  { id: "hours", label: "Ajustar horario, colores de marca y terminales Mercado Pago en Configuración", href: "/settings" },
  { id: "qr", label: "Descargar tu Código QR de Agenda Pública (/agendar) y compartirlo en WhatsApp/Instagram", href: "/settings" },
  { id: "pwa", label: "Instalar GlamOS en la pantalla de inicio de tu celular y hacer 1 cita de prueba", href: "/calendar" },
];

export function contextualQuestionsForPath(pathname: string): string[] {
  if (pathname.startsWith("/calendar")) {
    return [
      "¿Cómo agendo una cita nueva?",
      "Mi terminal Mercado Pago está dormida",
      "¿Cómo cobro un anticipo?",
    ];
  }
  if (pathname.startsWith("/dinero")) {
    return [
      "¿Cómo reparto gastos entre copropietarias?",
      "¿Cómo registro un gasto que pagó una socia?",
      "¿Cómo funciona la renta por silla?",
    ];
  }
  if (pathname.startsWith("/settings")) {
    return [
      "¿Cómo comparto el QR de mi agenda pública?",
      "¿Qué diferencia hay entre GlamOS y mi propio WABA?",
      "¿Cómo configuro la tarjeta de sellos?",
    ];
  }
  if (pathname.startsWith("/retoques") || pathname.startsWith("/services")) {
    return [
      "¿Cómo activo retoques en un servicio?",
      "¿Se envían mensajes a clientas que ya tienen cita?",
      "¿Cómo mando el ticket por WhatsApp?",
    ];
  }
  return [
    "¿Cómo dejo listo mi salón el primer día?",
    "Mi terminal Mercado Pago no despierta",
    "¿Cómo activo la agenda pública y el QR?",
  ];
}

/** Búsqueda local inteligente por puntaje de palabras clave (costo $0, instantánea). */
export function answerLocallyFromKnowledge(question: string): {
  reply: string;
  links: { label: string; href: string }[];
} {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const qNorm = norm(question);
  const tokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);

  const scored = HELP_GUIDES.map((g) => {
    let score = 0;
    const haystack = norm(`${g.title} ${g.summary} ${g.keywords.join(" ")} ${g.steps.join(" ")}`);
    for (const kw of g.keywords) {
      if (qNorm.includes(norm(kw))) score += 5;
    }
    for (const t of tokens) {
      if (haystack.includes(t)) score += 2;
    }
    return { guide: g, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      reply:
        "No encontré una guía exacta para esa pregunta, pero puedes revisar el Centro de Ayuda completo o preguntarme por temas como: agendar citas, terminal Mercado Pago, copropietarias/renta por silla, retoques WhatsApp, agenda pública QR o tarjeta de sellos.",
      links: [{ label: "Abrir Centro de Ayuda", href: "/ayuda" }],
    };
  }

  const top = scored[0].guide;
  const stepsText = top.steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
  const links: { label: string; href: string }[] = [];
  if (top.actionHref && top.actionLabel) {
    links.push({ label: top.actionLabel, href: top.actionHref });
  }
  if (scored[1] && scored[1].score >= 4 && scored[1].guide.actionHref && scored[1].guide.actionLabel) {
    if (!links.some((l) => l.href === scored[1].guide.actionHref)) {
      links.push({ label: scored[1].guide.actionLabel, href: scored[1].guide.actionHref });
    }
  }

  return {
    reply: `${top.title}\n\n${stepsText}`,
    links,
  };
}
