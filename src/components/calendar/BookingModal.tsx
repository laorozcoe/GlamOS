import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import Select from "@/components/form/Select";
import InputField from '@/components/form/input/InputField';
import { ServiceSelector } from "@/components/calendar/ServiceSelector";
import { ProductBrowserModal } from "@/components/calendar/ProductBrowserModal";
import Button from "../ui/button/Button";
import { Trash, User, Calendar, Sparkles, Search, Check, X, Tag, Plus, MessageCircle, CheckCircle2, Clock } from 'lucide-react';
import Label from "@/components/form/Label";
import { useBusiness } from "@/context/BusinessContext";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

interface BookingModalProps {
    isOpen: boolean;
    onClose: () => void;
    isEditing: boolean;
    employees: any[];
    services: any[];
    customers: any[];
    servicesCategories: any[];
    selectedCategory: string | null;
    setSelectedCategory: (id: string) => void;
    selectedEmployee: any;
    setSelectedEmployee: (val: any) => void;
    customer: { name: string; phone: string };
    handleChangeCustomer: (e: any) => void;
    date: string; setDate: (v: string) => void;
    time: string; setTime: (v: string) => void;
    timeEnd: string; setTimeEnd: (v: string) => void;
    paymentStatus?: string;
    appointments: any[];
    onAddService: (s: any) => void;
    onDeleteService: (idx: number) => void;
    onDeleteAppointment: () => void;
    setCustomer: (customer: any) => void;
    total: number;
    /** Lo que la clienta ya dejo de anticipo en esta cita. */
    anticipado?: number;
    flashCategory: string | null;
    onSave: () => void;
    /** Hay un guardado en vuelo: el botón se bloquea para no duplicar la cita. */
    guardando?: boolean;
    onOpenPay: () => void;
    setExtraServicesModal: (val: boolean) => void;
    isAdmin?: boolean;
    canCreateAppointments?: boolean;
    canViewClientData?: boolean;
    onResolveGhost?: (id: string, approve: boolean) => void;
    appointmentStatus?: string;
    appointmentSource?: string;
    updatingStatus?: boolean;
    onConfirmAppointment?: (openWhatsApp?: boolean) => void;
    onRejectAppointment?: () => void;
}

export const BookingModal: React.FC<BookingModalProps> = (props) => {
    const {
        isOpen, onClose, isEditing, paymentStatus = "UNPAID",
        employees, selectedEmployee, setSelectedEmployee,
        customer, handleChangeCustomer,
        date, setDate, time, setTime, timeEnd, setTimeEnd,
        appointments, onDeleteService, total, anticipado = 0,
        onSave, guardando = false, onOpenPay, onDeleteAppointment, setExtraServicesModal,
        customers, setCustomer, isAdmin, canCreateAppointments, canViewClientData = true, onResolveGhost,
        appointmentStatus, appointmentSource, updatingStatus = false, onConfirmAppointment, onRejectAppointment
    } = props;
    const business = useBusiness();

    const isPendingWebRequest =
        isEditing && appointmentSource === "PUBLIC_WEB" && appointmentStatus === "PENDING";

    const cleanPhoneDigits = (customer?.phone || "").replace(/\D/g, "");
    const openClientWhatsApp = () => {
        const firstName = (customer?.name || "").trim().split(/\s+/)[0] || "";
        const empName = selectedEmployee?.user?.name || "nuestro equipo";
        const msg =
            isPendingWebRequest
                ? `¡Hola${firstName ? ` ${firstName}` : ""}! ✨ Recibimos tu solicitud de cita en *${business?.name || "nuestro salón"}* para el *${date}* a las *${time}* con *${empName}*.`
                : `¡Hola${firstName ? ` ${firstName}` : ""}! ✨ Te escribimos de *${business?.name || "nuestro salón"}* respecto a tu cita del *${date}* a las *${time}* con *${empName}*.`;
        const url = buildWhatsAppUrl(customer?.phone, msg, business?.countryCode || "MX");
        window.open(url, "_blank", "noopener,noreferrer");
    };

    // --- ESTADOS ---
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
    const [isServiceBrowserOpen, setIsServiceBrowserOpen] = useState(false);
    const [isProductBrowserOpen, setIsProductBrowserOpen] = useState(false);
    const [customerSearch, setCustomerSearch] = useState("");
    const [showInlineSuggestions, setShowInlineSuggestions] = useState(false);

    useEffect(() => {
        if (!isOpen) {
            setCustomerSearch("");
            setShowInlineSuggestions(false);
        }
    }, [isOpen]);

    // --- HELPERS ---
    // El anticipo nunca puede pasar del total: si la clienta quito servicios
    // despues de dejarlo, lo que sobra se resuelve en el cobro, no aqui.
    const anticipoAplicado = Math.min(anticipado, total);
    const porCobrar = Math.max(0, total - anticipoAplicado);

    const employeeOptions = employees.map((e: any) => ({
        value: e.id,
        label: `${e.user.name} ${e.user.lastName}`
    }));

    const inlineCustomerMatches = useMemo(() => {
        if (!showInlineSuggestions) return [];
        const qName = (customer?.name || "").trim().toLowerCase();
        const qPhone = (customer?.phone || "").replace(/\D/g, "");
        if (qName.length < 2 && qPhone.length < 3) return [];

        return customers
            .filter((cc: any) => {
                const nameMatch = qName.length >= 2 && (cc.name || "").toLowerCase().includes(qName);
                const phoneDigits = (cc.phone || "").replace(/\D/g, "");
                const phoneMatch = qPhone.length >= 3 && phoneDigits.includes(qPhone);
                // Ocultar si ya coincide exactamente con el cliente actual
                const exactSame =
                    (cc.name || "").trim().toLowerCase() === qName &&
                    phoneDigits === qPhone;
                return (nameMatch || phoneMatch) && !exactSame;
            })
            .slice(0, 5);
    }, [customers, customer?.name, customer?.phone, showInlineSuggestions]);

    const filteredModalCustomers = useMemo(() => {
        const q = customerSearch.trim().toLowerCase();
        if (!q) return customers;
        const qDigits = q.replace(/\D/g, "");
        return customers.filter((cc: any) => {
            const nameHit = (cc.name || "").toLowerCase().includes(q);
            const phoneHit = qDigits.length > 0 && (cc.phone || "").replace(/\D/g, "").includes(qDigits);
            return nameHit || phoneHit;
        });
    }, [customers, customerSearch]);

    const quickServices = useMemo(() => (props.services || []).slice(0, 6), [props.services]);

    const getServiceCountInTicket = (serviceId: string) =>
        appointments.filter((a: any) => a.serviceId === serviceId && !a.isPendingRemove).length;

    const handleRemoveInstance = (serviceId: any) => {
        const indexToRemove = [...appointments].reverse().findIndex((a: any) => a.serviceId === serviceId);
        if (indexToRemove !== -1) {
            const realIndex = appointments.length - 1 - indexToRemove;
            onDeleteService(realIndex);
        }
    };

    const handleSelectCustomer = (selected: any) => {
        setCustomer({
            name: selected.name || "",
            phone: selected.phone || "",
        });
        setShowInlineSuggestions(false);
        setCustomerSearch("");
        setIsSearchModalOpen(false);
    };

    return (
        <>
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                className="max-w-3xl sm:max-w-7xl sm:h-[85svh] bg-gray-100 dark:bg-gray-950 shadow-2xl overflow-hidden flex flex-col p-0"
                mobileVariant="fullscreen"
                showCloseButton={true}
            >
                {/* --- HEADER FIJO (blanco con sombra hacia el scroll gris) --- */}
                <div className="flex-none px-5 py-3.5 pr-16 sm:px-6 sm:py-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_2px_10px_rgba(15,23,42,0.07)] flex justify-between items-center z-20">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <Label className="text-xl sm:text-2xl font-black leading-tight mb-0">
                                {isEditing ? "Detalle de Cita" : "Nueva Cita"}
                            </Label>
                            {isPendingWebRequest && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-200">
                                    <Clock size={12} />
                                    Por confirmar (Web)
                                </span>
                            )}
                            {isEditing && appointmentSource === "PUBLIC_WEB" && appointmentStatus === "CONFIRMED" && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                                    <CheckCircle2 size={12} />
                                    Confirmada (Web)
                                </span>
                            )}
                        </div>
                        <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                            {isPendingWebRequest
                                ? "Esta cita fue solicitada desde tu agenda pública y espera tu confirmación."
                                : isEditing
                                ? "Visualiza y edita los detalles de la visita."
                                : "Desliza para completar los datos del servicio."}
                        </p>
                    </div>
                </div>

                {/* --- BANNER DE CONFIRMACIÓN PARA SOLICITUDES WEB PENDIENTES --- */}
                {isPendingWebRequest && (
                    <div className="flex-none border-b border-amber-200 bg-amber-50/90 px-5 py-3.5 sm:px-6 dark:border-amber-800/60 dark:bg-amber-950/40 z-10">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                            <p className="text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-100">
                                ¿Confirmas este horario para <strong>{customer?.name || "la clienta"}</strong>?
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                {onConfirmAppointment && (
                                    <button
                                        type="button"
                                        disabled={updatingStatus}
                                        onClick={() => onConfirmAppointment(true)}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                    >
                                        <MessageCircle size={15} />
                                        {updatingStatus ? "Confirmando..." : "Confirmar y enviar WhatsApp"}
                                    </button>
                                )}
                                {onConfirmAppointment && (
                                    <button
                                        type="button"
                                        disabled={updatingStatus}
                                        onClick={() => onConfirmAppointment(false)}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700 dark:bg-gray-900 dark:text-emerald-300"
                                    >
                                        <Check size={15} />
                                        Solo confirmar
                                    </button>
                                )}
                                {onRejectAppointment && (
                                    <button
                                        type="button"
                                        disabled={updatingStatus}
                                        onClick={onRejectAppointment}
                                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-800/60 dark:bg-gray-900 dark:text-red-400"
                                    >
                                        <X size={15} />
                                        Rechazar
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* --- BODY SCROLL (fondo gris claro con tarjetas blancas elevadas) --- */}
                <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden p-4 md:p-6 bg-gray-100 dark:bg-gray-950 custom-scrollbar lg:grid lg:grid-cols-12 lg:gap-6">

                    <div className="lg:col-span-7 lg:overflow-y-auto custom-scrollbar lg:pr-2 pb-4 lg:pb-0">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-5 mb-5 lg:mb-0">

                            {/* Bloque 1: Especialista */}
                            <div className="bg-white dark:bg-gray-900 p-4 md:p-5 rounded-2xl border border-gray-200/80 dark:border-gray-800 shadow-xs">
                                <Label className="text-sm font-bold text-gray-700 dark:text-gray-300 uppercase mb-3 flex items-center gap-2">
                                    <User size={18} className="text-brand-500" /> Especialista
                                </Label>
                                {employees.length > 0 && employees.length <= 6 ? (
                                    <div className="flex flex-wrap gap-2">
                                        {employees.map((emp: any) => {
                                            const active = String(selectedEmployee?.id || selectedEmployee || "") === String(emp.id);
                                            return (
                                                <button
                                                    key={emp.id}
                                                    type="button"
                                                    onClick={() => setSelectedEmployee(emp)}
                                                    className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all active:scale-95 ${
                                                        active
                                                            ? "bg-brand-500 border-brand-500 text-white shadow-xs"
                                                            : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200"
                                                    }`}
                                                >
                                                    {emp.user.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div>
                                        <Select
                                            className="w-full p-3 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:border-brand-500 dark:text-white"
                                            options={employeeOptions}
                                            placeholder="Seleccionar especialista..."
                                            value={selectedEmployee?.id || selectedEmployee || ""}
                                            onChange={(val) => {
                                                const emp = employees.find((e: any) => String(e.id) === val);
                                                setSelectedEmployee(emp || val);
                                            }}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Bloque 2: Fecha y Hora */}
                            <div className="bg-white dark:bg-gray-900 p-4 md:p-5 rounded-2xl border border-gray-200/80 dark:border-gray-800 shadow-xs">
                                <Label className="text-sm font-bold text-gray-700 dark:text-gray-300 uppercase mb-3 flex items-center gap-2">
                                    <Calendar size={18} className="text-brand-500" /> Fecha y Horario
                                </Label>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="col-span-2">
                                        <Label className="text-xs font-medium mb-1.5 block text-gray-500 dark:text-gray-400">Día</Label>
                                        <InputField type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full p-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white" />
                                    </div>
                                    <div>
                                        <Label className="text-xs font-medium mb-1.5 block text-gray-500 dark:text-gray-400">Inicio</Label>
                                        <InputField type="time" value={time} onChange={e => setTime(e.target.value)} className="w-full p-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white" />
                                    </div>
                                    <div>
                                        <Label className="text-xs font-medium mb-1.5 block text-gray-500 dark:text-gray-400">Fin</Label>
                                        <InputField type="time" value={timeEnd} onChange={e => setTimeEnd(e.target.value)} className="w-full p-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white" />
                                    </div>
                                </div>
                            </div>

                            {/* Bloque 3: Cliente (Ocupa 2 columnas en desktop) */}
                            {canViewClientData && (
                            <div className="md:col-span-2 bg-white dark:bg-gray-900 p-4 md:p-5 rounded-2xl border border-gray-200/80 dark:border-gray-800 shadow-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                    <Label className="text-sm font-bold text-gray-700 dark:text-gray-300 uppercase flex items-center gap-2 mb-0">
                                        <User size={18} className="text-brand-500" /> Datos del Cliente
                                    </Label>
                                    <div className="flex items-center gap-1.5">
                                        {cleanPhoneDigits.length >= 8 && (
                                            <button
                                                type="button"
                                                onClick={openClientWhatsApp}
                                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                                            >
                                                <MessageCircle size={14} /> WhatsApp
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setIsSearchModalOpen(true)}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                                        >
                                            <Search size={14} /> Directorio ({customers.length})
                                        </button>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <Label className="text-xs font-medium mb-1.5 block text-gray-500 dark:text-gray-400">Teléfono</Label>
                                        <InputField
                                            className="w-full p-3 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white"
                                            name="phone"
                                            value={customer.phone}
                                            type="tel"
                                            inputMode="tel"
                                            onChange={(e) => {
                                                setShowInlineSuggestions(true);
                                                handleChangeCustomer(e);
                                            }}
                                            placeholder="10 dígitos"
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-xs font-medium mb-1.5 block text-gray-500 dark:text-gray-400">Nombre</Label>
                                        <InputField
                                            className="w-full p-3 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm dark:text-white"
                                            name="name"
                                            value={customer.name}
                                            onChange={(e) => {
                                                setShowInlineSuggestions(true);
                                                handleChangeCustomer(e);
                                            }}
                                            placeholder="Escribe para buscar o registrar"
                                        />
                                    </div>
                                </div>

                                {/* Autocompletado instantáneo (1 toque) */}
                                {inlineCustomerMatches.length > 0 && (
                                    <div className="mt-3 rounded-xl border border-brand-200 dark:border-brand-800/70 bg-brand-50/40 dark:bg-brand-950/30 p-2">
                                        <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                                            Clientes coincidentes (toca para seleccionar)
                                        </p>
                                        <div className="divide-y divide-brand-100 dark:divide-brand-900/40">
                                            {inlineCustomerMatches.map((cc: any) => (
                                                <button
                                                    key={cc.id}
                                                    type="button"
                                                    onClick={() => handleSelectCustomer(cc)}
                                                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-white dark:hover:bg-gray-800 transition-colors"
                                                >
                                                    <span className="truncate text-sm font-bold text-gray-800 dark:text-white">
                                                        {cc.name}
                                                    </span>
                                                    <span className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                                                        {cc.phone || "Sin tel."}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            )}
                        </div>
                    </div>

                    {/* Bloque 4: Servicios */}
                    <div className="lg:col-span-5 bg-white dark:bg-gray-900 p-4 md:p-5 rounded-2xl border border-gray-200/80 dark:border-gray-800 shadow-xs lg:flex lg:flex-col lg:h-full lg:overflow-hidden">
                        <div className="flex-none flex flex-col xl:flex-row justify-between items-start xl:items-center mb-4 gap-3">
                            <Label className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                                <Tag size={18} className="text-brand-500" /> Servicios ({appointments.length})
                            </Label>
                            <div className="flex gap-2 w-full sm:w-auto">
                                <Button
                                    variant="outline"
                                    onClick={() => setExtraServicesModal(true)}
                                    className="px-3 py-2 text-xs sm:text-sm border-brand-200 text-brand-600 hover:bg-brand-50 flex-1 sm:flex-none dark:border-brand-800 dark:text-brand-400 dark:hover:bg-brand-900/30"
                                >
                                    + Extra
                                </Button>
                                <Button
                                    onClick={() => setIsServiceBrowserOpen(true)}
                                    className="px-3.5 py-2 text-xs sm:text-sm flex-1 sm:flex-none bg-brand-500 hover:bg-brand-600 shadow-sm"
                                >
                                    + Servicio
                                </Button>
                                <Button
                                    onClick={() => setIsProductBrowserOpen(true)}
                                    className="px-3.5 py-2 text-xs sm:text-sm flex-1 sm:flex-none bg-blue-500 hover:bg-blue-600 shadow-sm"
                                >
                                    + Producto
                                </Button>
                            </div>
                        </div>

                        {/* Chips rápidos de servicios (1 toque sin abrir sub-modal) */}
                        {quickServices.length > 0 && (
                            <div className="flex-none mb-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-1.5">
                                    Acceso rápido
                                </p>
                                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                                    {quickServices.map((svc: any) => {
                                        const count = getServiceCountInTicket(svc.id);
                                        return (
                                            <button
                                                key={svc.id}
                                                type="button"
                                                onClick={() => props.onAddService(svc)}
                                                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                                                    count > 0
                                                        ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
                                                        : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                                                }`}
                                            >
                                                <Plus size={12} />
                                                <span className="max-w-[130px] truncate">{svc.name}</span>
                                                <span className="text-[11px] opacity-75">${svc.price}</span>
                                                {count > 0 && (
                                                    <span className="rounded-full bg-brand-500 px-1.5 text-[10px] font-bold text-white">
                                                        {count}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="flex-1 lg:overflow-y-auto custom-scrollbar space-y-3 lg:pr-2 lg:pb-6">
                            {appointments.length === 0 ? (
                                <div className="h-32 flex flex-col items-center justify-center text-gray-400 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-2xl bg-gray-50/50 dark:bg-gray-800/30">
                                    <Sparkles className="mb-2 opacity-50" size={24} />
                                    <span className="text-sm font-medium">El ticket está vacío</span>
                                </div>
                            ) : (
                                appointments.map((apt: any, index: number) => (
                                    <div key={index} className={`p-4 rounded-xl shadow-sm border flex justify-between items-center transition-all ${apt.isPending
                                        ? 'border-orange-400 border-dashed bg-orange-50/50 dark:bg-orange-900/20'
                                        : apt.isPendingRemove
                                            ? 'border-red-200 border-dashed bg-red-50/30 opacity-70 dark:bg-red-900/10'
                                            : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700'
                                        }`}>
                                        <div className="overflow-hidden pr-2">
                                            <Label className="font-bold flex items-center flex-wrap gap-2 dark:text-white">
                                                <span className={apt.isPendingRemove ? "line-through text-gray-500" : ""}>{apt.name}</span>
                                                {apt.isPending && (
                                                    <span className="text-[10px] bg-orange-100 text-orange-800 px-2 py-0.5 rounded-md font-bold tracking-wider border border-orange-200">
                                                        Esperando Autorización
                                                    </span>
                                                )}
                                                {apt.isPendingRemove && (
                                                    <span className="text-[10px] bg-red-100 text-red-800 px-2 py-0.5 rounded-md font-bold tracking-wider border border-red-200">
                                                        Pendiente Quitar
                                                    </span>
                                                )}
                                            </Label>
                                            <div className="flex gap-3 text-sm text-gray-500 dark:text-gray-400 mt-1.5 font-medium">
                                                <Label className={apt.isPendingRemove ? "line-through" : "text-brand-600 dark:text-brand-400 font-bold"}>${apt.price}</Label>
                                                <Label className={apt.isPendingRemove ? "line-through" : ""}>• {apt.duration} min</Label>
                                            </div>
                                        </div>
                                        <div className="flex gap-2 ml-4">
                                            {isAdmin && (apt.isPending || apt.isPendingRemove) && apt.requestId ? (
                                                <>
                                                    <button onClick={() => onResolveGhost && onResolveGhost(apt.requestId, false)} className="w-9 h-9 flex items-center justify-center text-red-600 bg-red-50 rounded-full hover:bg-red-100 transition-colors" title="Rechazar">
                                                        <X size={18} />
                                                    </button>
                                                    <button onClick={() => onResolveGhost && onResolveGhost(apt.requestId, true)} className="w-9 h-9 flex items-center justify-center text-green-600 bg-green-50 rounded-full hover:bg-green-100 transition-colors" title="Aprobar">
                                                        <Check size={18} />
                                                    </button>
                                                </>
                                            ) : (
                                                <button onClick={() => onDeleteService(index)} className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-red-500 rounded-full hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors">
                                                    <Trash size={18} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                    </div>
                </div>

                <div className="flex-none p-4 md:p-5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_-4px_14px_rgba(15,23,42,0.09)] flex flex-col md:flex-row justify-between items-center gap-3 z-20">
                    <div className="w-full md:w-auto flex justify-between md:justify-start items-center gap-6">
                        <div>
                            <Label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">Costo Estimado</Label>
                            <Label className="text-3xl font-black text-gray-900 dark:text-white">${total.toLocaleString()}</Label>
                            {anticipoAplicado > 0 && (
                                <p className="mt-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                                    ${anticipoAplicado.toLocaleString()} de anticipo
                                    <span className="font-normal text-gray-500 dark:text-gray-400"> &middot; restan ${porCobrar.toLocaleString()}</span>
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap md:flex-nowrap gap-3 w-full md:w-auto">
                        {isAdmin && isEditing && (
                            <Button variant="outline" className="flex-1 md:flex-none border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-900/20" onClick={() => setIsDeleteModalOpen(true)}>
                                Eliminar
                            </Button>
                        )}
                        {canCreateAppointments && (
                            <Button onClick={onSave} disabled={guardando} variant="outline" className="flex-1 md:flex-none font-bold">
                                {guardando ? "Guardando..." : isEditing ? "Guardar" : "Agendar"}
                            </Button>
                        )}

                        {isAdmin && (
                            <Button onClick={onOpenPay} className="w-full md:w-auto px-8 bg-green-600 hover:bg-green-700 shadow-lg text-white font-bold">
                                {anticipoAplicado > 0 ? `Cobrar $${porCobrar.toLocaleString()}` : "Cobrar Ahora"}
                            </Button>
                        )}
                    </div>
                </div>
            </Modal>

            {/* Sub-Modal: Selector de Catálogo */}
            <Modal isOpen={isServiceBrowserOpen} onClose={() => setIsServiceBrowserOpen(false)} className="max-w-lg sm:max-w-7xl sm:h-[90svh] p-0 overflow-hidden flex flex-col bg-gray-100 dark:bg-gray-950" mobileVariant="fullscreen" showCloseButton={true}>
                <div className="flex-none p-4 pr-14 sm:p-5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_2px_10px_rgba(15,23,42,0.07)] text-left sm:text-center z-10">
                    <Label className="font-bold text-lg dark:text-white">Catálogo de Servicios</Label>
                    <p className="text-xs text-gray-500 mt-0.5">Toca los servicios para añadirlos al ticket</p>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-4 custom-scrollbar bg-gray-100 dark:bg-gray-950">
                    <ServiceSelector
                        services={props.services}
                        servicesCategories={props.servicesCategories}
                        selectedCategory={props.selectedCategory}
                        setSelectedCategory={props.setSelectedCategory}
                        onAddService={(service: any) => {
                            props.onAddService(service);
                        }}
                        flashCategory={props.flashCategory}
                        appointments={appointments}
                        onRemoveService={handleRemoveInstance}
                    />
                </div>
                <div className="flex-none p-4 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-[0_-4px_14px_rgba(15,23,42,0.09)] z-10">
                    <Button className="w-full min-h-12 font-bold" onClick={() => setIsServiceBrowserOpen(false)}>Hecho</Button>
                </div>
            </Modal>

            {/* Sub-Modal: Selector de Productos */}
            <ProductBrowserModal
                isOpen={isProductBrowserOpen}
                onClose={() => setIsProductBrowserOpen(false)}
                onAddProduct={(product, price) => {
                    props.onAddService({
                        productId: product.id,
                        name: product.name,
                        price: price,
                        duration: 0
                    });
                }}
            />

            {/* Modal Eliminar */}
            <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} className="max-w-sm p-6 rounded-2xl bg-white dark:bg-gray-900">
                <Label className="text-lg font-bold mb-2 dark:text-white">¿Eliminar cita?</Label>
                <Label className="text-gray-500 text-sm mb-6 block">Esta acción borrará la cita del calendario. No se puede deshacer.</Label>
                <div className="flex gap-3">
                    <Button variant="outline" className="flex-1" onClick={() => setIsDeleteModalOpen(false)}>Cancelar</Button>
                    <Button className="flex-1 bg-red-600 hover:bg-red-700 text-white" onClick={() => { onDeleteAppointment(); setIsDeleteModalOpen(false); }}>Eliminar</Button>
                </div>
            </Modal>

            {/* Search Customer */}
            <Modal isOpen={isSearchModalOpen} onClose={() => { setIsSearchModalOpen(false); setCustomerSearch(""); }} className="max-w-md p-5 sm:p-6 rounded-2xl bg-white dark:bg-gray-900">
                <Label className="text-lg font-bold mb-3 pr-10 block dark:text-white">Buscar cliente</Label>
                <div className="relative mb-3">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Buscar por nombre o teléfono..."
                        autoFocus
                        className="h-11 w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-9 text-sm text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden"
                    />
                    {customerSearch && (
                        <button
                            type="button"
                            onClick={() => setCustomerSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:text-gray-600"
                            aria-label="Limpiar búsqueda"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>
                <ul className="overflow-y-auto max-h-[55vh] divide-y divide-gray-100 dark:divide-gray-800 overscroll-contain custom-scrollbar">
                    {filteredModalCustomers.map((cc: any) => (
                        <li
                            onClick={() => handleSelectCustomer(cc)}
                            key={cc.id}
                            className="py-3 px-2.5 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors group flex items-center justify-between gap-2"
                        >
                            <span className="truncate text-sm font-bold text-brand-600 dark:text-brand-400 group-hover:text-brand-700">
                                {cc.name}
                            </span>
                            <span className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                                {cc.phone || "Sin teléfono"}
                            </span>
                        </li>
                    ))}
                    {filteredModalCustomers.length === 0 && (
                        <div className="py-8 text-center text-gray-500 text-sm">
                            {customers.length === 0 ? "No hay clientes registrados" : "Sin coincidencias"}
                        </div>
                    )}
                </ul>
            </Modal>
        </>
    );
};