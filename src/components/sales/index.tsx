"use client";

import React, { useMemo, useState } from "react";
import { MessageCircle, Printer, Search, X } from "lucide-react";
import { toast } from "react-toastify";
import { buildDigitalTicketMessage, buildWhatsAppUrl } from "@/lib/whatsapp";

import DataTable, { type Column } from "@/components/ui/table/DataTable";
import Pagination from "@/components/tables/Pagination";
import { Modal } from "@/components/ui/modal";
import Button from "../ui/button/Button";
import Label from "@/components/form/Label";
import { useBusiness } from "@/context/BusinessContext";
import { usePrinter } from "@/hooks/usePrinter";
import { PaymentMethodBadge, SaleAmount } from "./PaymentMeta";

/** Formateo determinista en horario de México para evitar diferencias SSR vs cliente. */
const formatSaleDate = (dateInput: string | Date | null | undefined): string => {
    if (!dateInput) return "-";
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return "-";
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Mexico_City",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const period = get("dayPeriod").toLowerCase().replace(/\./g, "").replace(/\s+/g, "");
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} ${period}`;
};

export default function SalesTable({ sales }: any) {
    const business = useBusiness();
    const { printTicket } = usePrinter();

    const [currentPage, setCurrentPage] = useState(1);
    const [selectedSale, setSelectedSale] = useState<any | null>(null);
    const [isSaleDetailOpen, setIsSaleDetailOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const itemsPerPage = 7;

    const methodLabels: Record<string, string> = {
        CASH: "efectivo",
        CARD: "tarjeta",
        TRANSFER: "transferencia",
    };

    const filteredSales = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return sales;
        return (sales || []).filter((sale: any) => {
            const folio = String(sale.folio ?? "").toLowerCase();
            const emp = `${sale.employee?.user?.name ?? ""} ${sale.employee?.user?.lastName ?? ""}`.toLowerCase();
            const clientTxt = `${sale.client?.name ?? ""} ${sale.appointment?.guestName ?? ""}`.toLowerCase();
            const itemsText = (sale.items || []).map((i: any) => i.description || "").join(" ").toLowerCase();
            const methodsText = (sale.payments || [])
                .map((p: any) => `${p.method || ""} ${methodLabels[p.method] || ""}`)
                .join(" ")
                .toLowerCase();
            return folio.includes(q) || emp.includes(q) || clientTxt.includes(q) || itemsText.includes(q) || methodsText.includes(q);
        });
    }, [sales, searchQuery]);

    // Lógica de paginación
    const totalPages = Math.max(1, Math.ceil(filteredSales.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const startIndex = (safePage - 1) * itemsPerPage;
    const currentData = filteredSales.slice(startIndex, startIndex + itemsPerPage);

    const handleReprintSale = async (sale: any) => {
        try {
            const completedPayment = sale?.payments?.find((p: any) => p.status === "COMPLETED") || sale?.payments?.[0];
            const items = (sale?.items || []).map((item: any) => ({
                quantity: item.quantity || 1,
                ticket_desc: item.description || "Servicio",
                price: Number(item.price || 0) * Number(item.quantity || 1)
            }));

            const totalFallback = items.reduce((acc: number, item: any) => acc + Number(item.price || 0), 0);
            const createdAt = new Date(sale.createdAt || new Date());

            const printed = await printTicket({
                businessName: business?.name || "",
                folio: sale.folio || sale.id?.slice(-6) || "SALE",
                total: Number(sale.total ?? totalFallback),
                paymentMethod: (sale?.payments?.length || 0) > 1 ? "MÚLTIPLE" : (completedPayment?.method || "N/A"),
                received: Number(completedPayment?.amountReceived ?? sale.total ?? totalFallback),
                change: Number(completedPayment?.changeReturned ?? 0),
                date: createdAt.toLocaleDateString("es-MX"),
                time: createdAt.toLocaleTimeString("es-MX", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: true
                }),
                items
            });

            if (printed) {
                toast.success("Ticket reenviado a impresora.");
            } else {
                toast.info("No hay impresora USB conectada.");
            }
        } catch (error) {
            console.error("Error reimprimiendo ticket de venta:", error);
            toast.error("No se pudo reimprimir el ticket.");
        }
    };

    const handleSendWhatsAppTicket = (sale: any) => {
        const completedPayment = sale?.payments?.find((p: any) => p.status === "COMPLETED") || sale?.payments?.[0];
        const paymentMethod =
            (sale?.payments?.length || 0) > 1
                ? "MÚLTIPLE"
                : completedPayment?.method || null;

        const items = (sale?.items || []).map((item: any) => ({
            description: item.description || "Servicio",
            quantity: Number(item.quantity || 1),
            price: Number(item.price || 0),
            couponCovered: Boolean(item.couponCovered),
        }));
        const totalFallback = items.reduce(
            (acc: number, item: any) => acc + Number(item.price || 0) * Number(item.quantity || 1),
            0
        );
        const clientName = sale.client?.name || sale.appointment?.guestName || null;
        const phone = sale.client?.phone || sale.appointment?.guestPhone || null;
        const cc = sale.client?.countryCode || sale.appointment?.countryCode || business?.countryCode || "MX";

        const loyaltyToken = sale.client?.publicToken || null;
        const loyaltyUrl =
            loyaltyToken && typeof window !== "undefined"
                ? `${window.location.origin}/c/${loyaltyToken}`
                : null;

        const msg = buildDigitalTicketMessage({
            businessName: business?.name || "GlamOS",
            folio: sale.folio || sale.id?.slice(-6) || null,
            dateStr: formatSaleDate(sale.createdAt),
            clientName,
            employeeName: employeeName(sale),
            items,
            subtotal: sale.subtotal ?? null,
            discount: sale.discount ?? null,
            total: Number(sale.total ?? totalFallback),
            paymentMethod,
            loyaltyUrl,
        });
        const url = buildWhatsAppUrl(phone, msg, cc);
        window.open(url, "_blank", "noopener,noreferrer");
    };

    const handleOpenSaleDetail = (sale: any) => {
        setSelectedSale(sale);
        setIsSaleDetailOpen(true);
    };

    const employeeName = (sale: any) =>
        sale.employee?.user
            ? `${sale.employee.user.name ?? ""} ${sale.employee.user.lastName ?? ""}`.trim()
            : "Sin asignar";

    // Una sola definición de columnas para la tabla y para las tarjetas.
    const columns: Column<any>[] = [
        {
            key: "ticket",
            header: "Ticket",
            primary: true,
            cell: (sale) => (
                <div className="flex items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold uppercase text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                        {sale.folio}
                    </div>
                    <SaleAmount sale={sale} />
                </div>
            ),
        },
        {
            key: "empleado",
            header: "Empleado",
            cell: (sale) => <span className="block truncate">{employeeName(sale)}</span>,
        },
        {
            key: "total",
            header: "Total",
            align: "right",
            className: "tabular-nums",
            // En tarjeta el importe ya viaja junto al folio, en el título.
            hideOnCard: true,
            cell: (sale) => <SaleAmount sale={sale} />,
        },
        {
            key: "metodo",
            header: "Método",
            cell: (sale) => <PaymentMethodBadge sale={sale} />,
        },
        {
            key: "fecha",
            header: "Fecha",
            className: "whitespace-nowrap tabular-nums",
            cell: (sale) => formatSaleDate(sale.createdAt),
        },
        {
            key: "acciones",
            header: "Ticket",
            align: "right",
            // En tarjeta el botón va a lo ancho en cardFooter.
            hideOnCard: true,
            cell: (sale) => (
                <div className="inline-flex items-center justify-end gap-1.5">
                    <button
                        type="button"
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            handleSendWhatsAppTicket(sale);
                        }}
                        title="Enviar ticket por WhatsApp"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                    >
                        <MessageCircle size={16} />
                    </button>
                    <Button
                        type="button"
                        variant="primary"
                        className="inline-flex items-center justify-center p-0"
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            handleReprintSale(sale);
                        }}
                        title="Reimprimir ticket"
                    >
                        <Printer size={16} />
                    </Button>
                </div>
            ),
        },
    ];

    return (
        <>
            <div className="mb-5 flex flex-col gap-3">
                <div className="relative w-full sm:max-w-md">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setCurrentPage(1);
                        }}
                        placeholder="Buscar por folio, especialista, servicio o método..."
                        className="h-11 w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-10 pr-9 text-sm text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery("");
                                setCurrentPage(1);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:text-gray-600"
                            aria-label="Limpiar búsqueda"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                        Mostrando {filteredSales.length === 0 ? 0 : startIndex + 1} a {Math.min(startIndex + itemsPerPage, filteredSales.length)} de {filteredSales.length} ventas
                    </p>
                    {totalPages > 1 && (
                        <Pagination
                            currentPage={safePage}
                            totalPages={totalPages}
                            onPageChange={setCurrentPage}
                        />
                    )}
                </div>
            </div>

            <DataTable
                columns={columns}
                rows={currentData}
                rowKey={(sale) => sale.id}
                onRowClick={handleOpenSaleDetail}
                empty={searchQuery ? "No hay ventas que coincidan con tu búsqueda." : "No hay ventas en este periodo."}
                cardFooter={(sale) => (
                    <div className="flex gap-2 w-full">
                        <button
                            type="button"
                            onClick={(e: React.MouseEvent) => {
                                e.stopPropagation();
                                handleSendWhatsAppTicket(sale);
                            }}
                            title="Enviar ticket por WhatsApp"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                        >
                            <MessageCircle size={16} />
                            <span>WhatsApp</span>
                        </button>
                        <Button
                            type="button"
                            variant="primary"
                            className="flex-1"
                            onClick={(e: React.MouseEvent) => {
                                e.stopPropagation();
                                handleReprintSale(sale);
                            }}
                            title="Reimprimir ticket"
                        >
                            <Printer size={16} />
                            <span className="ml-1.5">Imprimir</span>
                        </Button>
                    </div>
                )}
            />

            <Modal
                isOpen={isSaleDetailOpen}
                onClose={() => setIsSaleDetailOpen(false)}
                className="max-w-xl overflow-hidden p-0"
            >
                <div className="border-b border-gray-200 bg-gray-50 p-5 dark:border-gray-700 dark:bg-gray-800">
                    <Label className="text-lg font-bold">Detalle de Venta</Label>
                    <Label color="text-brand-500 dark:text-brand-400" className="mt-1 text-sm text-gray-500">
                        Folio: {selectedSale?.folio || selectedSale?.id?.slice(-6)}
                    </Label>
                </div>

                <div className="max-h-[60vh] space-y-4 overflow-y-auto p-5">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <Label className="text-gray-500">Empleado</Label>
                            <Label className="font-semibold">{selectedSale?.employee?.user?.name} {selectedSale?.employee?.user?.lastName}</Label>
                            {(selectedSale?.client?.name || selectedSale?.appointment?.guestName) && (
                                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                    Cliente: <strong className="text-gray-800 dark:text-gray-200">{selectedSale.client?.name || selectedSale.appointment?.guestName}</strong>
                                </p>
                            )}
                        </div>
                        <div className="text-right">
                            <Label className="text-gray-500">Fecha</Label>
                            <Label className="font-semibold">
                                {formatSaleDate(selectedSale?.createdAt)}
                            </Label>
                        </div>
                    </div>

                    {/* Cupón aplicado */}
                    {selectedSale?.coupon && (
                        <div className="flex items-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-3 py-2 text-sm dark:border-purple-700 dark:bg-purple-900/20">
                            <span className="text-purple-500">🎟</span>
                            <span className="font-semibold text-purple-700 dark:text-purple-300">
                                {selectedSale.coupon.category === "COURTESY" ? "Cortesía" : "Cupón"}: {selectedSale.coupon.code}
                            </span>
                            <span className="ml-auto font-bold text-purple-600 dark:text-purple-400">
                                -{selectedSale?.discount > 0 ? `$${Number(selectedSale.discount).toLocaleString()}` : "aplicado"}
                            </span>
                        </div>
                    )}

                    <div className="space-y-2 rounded-xl border p-4">
                        <Label className="text-xs font-bold uppercase text-gray-500">Servicios</Label>
                        {(selectedSale?.items || []).length > 0 ? (
                            selectedSale.items.map((item: any) => (
                                <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                        <Label className="truncate">{item.description} x{item.quantity || 1}</Label>
                                        {item.couponCovered && (
                                            <span className="shrink-0 rounded-full border border-green-200 bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-700 dark:border-green-700 dark:bg-green-900/40 dark:text-green-400">
                                                Cortesía
                                            </span>
                                        )}
                                    </div>
                                    <Label color={item.couponCovered ? "text-green-600 dark:text-green-400" : "text-brand-500 dark:text-brand-400"} className="shrink-0 font-semibold">
                                        {item.couponCovered ? <span className="mr-1 text-xs text-gray-400 line-through">${Number(item.price || 0) * Number(item.quantity || 1)}</span> : null}
                                        {item.couponCovered ? "$0" : `$${Number(item.price || 0) * Number(item.quantity || 1)}`}
                                    </Label>
                                </div>
                            ))
                        ) : (
                            <p className="text-sm text-gray-500">Sin items registrados.</p>
                        )}
                    </div>

                    <div className="space-y-2 rounded-xl border p-4 text-sm">
                        {selectedSale?.discount > 0 && (
                            <>
                                <div className="flex justify-between">
                                    <Label className="text-gray-500">Subtotal</Label>
                                    <Label className="font-semibold">${selectedSale?.subtotal ?? 0}</Label>
                                </div>
                                <div className="flex justify-between text-green-600 dark:text-green-400">
                                    <Label>Descuento</Label>
                                    <Label className="font-semibold">-${selectedSale?.discount ?? 0}</Label>
                                </div>
                            </>
                        )}
                        <div className="flex items-center justify-between">
                            <Label className="text-gray-500">Método</Label>
                            {selectedSale && <PaymentMethodBadge sale={selectedSale} />}
                        </div>
                        <div className="flex justify-between">
                            <Label className="text-gray-500">Total cobrado {selectedSale?.mpFee > 0 ? "(bruto)" : ""}</Label>
                            <Label color="text-gray-500 dark:text-gray-400" className="font-semibold">${selectedSale?.total ?? 0}</Label>
                        </div>
                        {selectedSale?.mpFee != null && selectedSale.mpFee > 0 && (
                            <>
                                <div className="flex justify-between text-orange-600 dark:text-orange-400">
                                    <Label>Comisión MercadoPago (incl. IVA)</Label>
                                    <Label className="font-semibold">-${Number(selectedSale.mpFee).toFixed(2)}</Label>
                                </div>
                                {/* Neto destacado */}
                                <div className="mt-2 flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-4 py-3 dark:border-green-800 dark:bg-green-900/20">
                                    <Label className="font-bold text-green-700 dark:text-green-400">Depósito real (neto)</Label>
                                    <Label className="text-2xl font-extrabold text-green-700 dark:text-green-400">
                                        ${(selectedSale.mpNetReceived != null
                                            ? Number(selectedSale.mpNetReceived)
                                            : Number(selectedSale.total) - Number(selectedSale.mpFee)
                                        ).toFixed(2)}
                                    </Label>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-gray-200 p-4 dark:border-gray-700">
                    <Button variant="outline" className="flex-1 min-w-[90px]" onClick={() => setIsSaleDetailOpen(false)}>
                        Cerrar
                    </Button>
                    <button
                        type="button"
                        onClick={() => selectedSale && handleSendWhatsAppTicket(selectedSale)}
                        className="inline-flex flex-1 min-w-[130px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                    >
                        <MessageCircle size={16} />
                        <span>Ticket WA</span>
                    </button>
                    <Button className="flex-1 min-w-[115px]" onClick={() => selectedSale && handleReprintSale(selectedSale)}>
                        Reimprimir
                    </Button>
                </div>
            </Modal>
        </>
    );
}
