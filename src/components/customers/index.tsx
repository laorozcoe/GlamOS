"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gift, MessageCircle, RefreshCw, Search, Send, X } from "lucide-react";
import { toast } from "react-toastify";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";

import DataTable, { type Column } from "@/components/ui/table/DataTable";
import Badge from "../ui/badge/Badge";
import Pagination from "@/components/tables/Pagination";
import Moddal from "@/components/customers/Modal";
import { Modal } from "@/components/ui/modal";
import { createClientPrisma, updateClientPrisma, deleteClientPrisma } from "@/lib/prisma";
import { useBusiness } from "@/context/BusinessContext";
import type { Employee as PrismaEmployee } from "@prisma/client";

// Definimos la interfaz basada en tu esquema de Prisma
interface Client {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    notes: string | null;
    publicToken?: string | null;
    createdAt: string | Date;
    employee?: { user?: { name?: string } } | null;
    loyaltyPoints?: { points: number; totalStamps: number; rewardsEarned: number }[];
}

/**
 * Una membresía con los datos de la persona.
 *
 * Se deriva del modelo de Prisma en vez de escribirse a mano. La versión
 * anterior mentía sobre la base: declaraba `phone`, `bio` y `email` como
 * obligatorios cuando las tres columnas admiten null, y `createdAt` como
 * string cuando es Date. Nadie lo notó mientras el cliente de Prisma llegaba
 * como `any`; en cuanto se tipó, saltó.
 */
export type EmployeeUser = {
    name: string;
    lastName: string;
    email: string | null;
};

export type Employee = PrismaEmployee & {
    user: EmployeeUser;
};

interface CustomerTableProps {
    customers: Client[];
    employees: Employee[];
}

/** Número limpio para el enlace de WhatsApp: antepone prefijo MX (52) si son 10 dígitos. */
const waHref = (phone: string, text?: string) => {
    const digits = phone.replace(/\D/g, "");
    const normalized = digits.length === 10 ? `52${digits}` : digits;
    return text
        ? `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
        : `https://wa.me/${normalized}`;
};

const formatDateMx = (input: string | Date) => {
    const d = new Date(input);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("es-MX", {
        timeZone: "America/Mexico_City",
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

export default function CustomerTable({ customers, employees }: CustomerTableProps) {
    const router = useRouter();
    const business = useBusiness();

    const handleRefresh = () => {
        router.refresh();
    };

    usePullToRefresh(handleRefresh);

    const [origin, setOrigin] = useState("");
    useEffect(() => {
        setOrigin(window.location.origin);
    }, []);

    const buildCardWaHref = (customer: Client) => {
        const cardUrl = `${origin}/c/${customer.publicToken}`;
        const salonName = business?.name || "nuestro salón";
        const goal = (business as any)?.loyaltyStampsGoal ?? 5;
        const pts = customer.loyaltyPoints?.[0]?.points ?? 0;
        const firstName = (customer.name || "").trim().split(/\s+/)[0] || "";
        const greeting = firstName ? `¡Hola ${firstName}!` : "¡Hola!";
        const msg = `${greeting} ✨ Aquí tienes tu tarjeta de sellos de *${salonName}* (${pts}/${goal} sellos). Consúltala o agenda tu próxima cita aquí:\n${cardUrl}`;
        return customer.phone
            ? waHref(customer.phone, msg)
            : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    };

    const initialClient: Client = {
        id: "",
        name: "",
        phone: "",
        email: "",
        notes: "",
        createdAt: ""
    };

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [customerToEdit, setCustomerToEdit] = useState<Client>(initialClient); // id vacío = Crear nuevo
    const [openDeleteCustomer, setOpenDeleteCustomer] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [searchQuery, setSearchQuery] = useState("");
    const [saving, setSaving] = useState(false);

    const itemsPerPage = 7;

    const filteredCustomers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return customers;
        const qDigits = q.replace(/\D/g, "");
        return customers.filter((c) => {
            const nameMatch = (c.name || "").toLowerCase().includes(q);
            const emailMatch = (c.email || "").toLowerCase().includes(q);
            const empMatch = (c.employee?.user?.name || "").toLowerCase().includes(q);
            const phoneMatch = qDigits.length > 0 && (c.phone || "").replace(/\D/g, "").includes(qDigits);
            return nameMatch || emailMatch || empMatch || phoneMatch;
        });
    }, [customers, searchQuery]);

    // Lógica de paginación
    const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const startIndex = (safePage - 1) * itemsPerPage;
    const currentData = filteredCustomers.slice(startIndex, startIndex + itemsPerPage);

    // Abrir modal para CREAR
    const handleNewClient = () => {
        setCustomerToEdit(initialClient); // Limpiamos para que sea "Nuevo"
        setIsModalOpen(true);
    };

    // Abrir modal para EDITAR
    const handleEditClient = (customer: Client) => {
        setCustomerToEdit(customer);
        setIsModalOpen(true);
    };

    // Guardar (Recibe los datos del modal)
    const handleSaveCustomer = async (formData: any) => {
        if (saving) return;
        setSaving(true);
        try {
            if (formData.id) {
                await updateClientPrisma(formData.id, business?.id, formData.name, formData.phone, formData.email, formData.notes, formData.employeeId);
                toast.success("Cliente actualizado");
            } else {
                await createClientPrisma(business?.id, formData.name, formData.phone, formData.email, formData.notes, formData.employeeId);
                toast.success("Cliente creado");
            }
            setIsModalOpen(false);
            handleRefresh();
        } catch (err) {
            console.error("Error guardando cliente:", err);
            toast.error("No se pudo guardar el cliente.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteCustomer = () => {
        setOpenDeleteCustomer(true);
    };

    const deleteCustomer = async () => {
        try {
            await deleteClientPrisma(customerToEdit?.id, business?.id);
            setCustomerToEdit(initialClient);
            setIsModalOpen(false);
            setOpenDeleteCustomer(false);
            toast.success("Cliente eliminado");
            handleRefresh();
        } catch (err) {
            console.error("Error eliminando cliente:", err);
            toast.error("No se pudo eliminar el cliente.");
        }
    };

    // Una sola definición de columnas: DataTable la usa para la tabla en
    // pantalla ancha y para las tarjetas cuando no cabe.
    const columns: Column<Client>[] = [
        {
            key: "cliente",
            header: "Cliente",
            primary: true,
            cell: (customer) => (
                <div className="flex items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold uppercase text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                        {customer.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                        <span className="block truncate font-medium text-gray-800 dark:text-white/90">
                            {customer.name}
                        </span>
                        <span className="block truncate text-xs font-normal text-gray-500 dark:text-gray-400">
                            {customer.email || "Sin correo"}
                        </span>
                    </div>
                </div>
            ),
        },
        {
            key: "contacto",
            header: "WhatsApp",
            // En tarjeta se muestra como botón compacto de solo ícono en cardFooter.
            hideOnCard: true,
            cell: (customer) =>
                customer.phone ? (
                    <a
                        href={waHref(customer.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title={`WhatsApp: ${customer.phone}`}
                        aria-label={`Enviar WhatsApp a ${customer.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-400 transition-colors"
                    >
                        <MessageCircle size={17} />
                    </a>
                ) : (
                    <Badge size="sm" color="light">N/A</Badge>
                ),
        },
        {
            key: "empleado",
            header: "Empleado asignado",
            cell: (customer) => (
                <span className="block truncate">
                    {customer.employee?.user?.name || "Sin asignar"}
                </span>
            ),
        },
        {
            key: "sellos",
            header: "Lealtad",
            cell: (customer) => {
                const goal = (business as any)?.loyaltyStampsGoal ?? 5;
                const pts = customer.loyaltyPoints?.[0]?.points ?? 0;
                return (
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                            <Gift size={12} />
                            {pts}/{goal}
                        </span>
                        {/* Botón compartido solo en vista tabla (en móvil vive en cardFooter para no duplicarlo) */}
                        {customer.publicToken && (
                            <div className="hidden @3xl:inline-flex items-stretch overflow-hidden rounded-lg border border-brand-200 bg-white dark:border-brand-800/60 dark:bg-gray-900">
                                <a
                                    href={`/c/${customer.publicToken}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950/40"
                                    title="Ver tarjeta de lealtad"
                                >
                                    <Gift size={12} />
                                    <span>Tarjeta</span>
                                </a>
                                <span className="w-px bg-brand-200 dark:bg-brand-800/60" />
                                <a
                                    href={buildCardWaHref(customer)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center justify-center px-2 py-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                                    title="Enviar tarjeta por WhatsApp"
                                    aria-label={`Enviar tarjeta de ${customer.name} por WhatsApp`}
                                >
                                    <Send size={12} />
                                </a>
                            </div>
                        )}
                    </div>
                );
            },
        },
        {
            key: "registro",
            header: "Registro",
            cell: (customer) => formatDateMx(customer.createdAt),
        },
    ];

    return (
        <>
            <div className="mb-5 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setCurrentPage(1);
                            }}
                            placeholder="Buscar cliente por nombre o teléfono..."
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
                    <div className="flex items-center gap-2 shrink-0">
                        <Link
                            href="/retoques"
                            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 transition-colors"
                        >
                            <RefreshCw size={15} />
                            <span>Retoques</span>
                        </Link>
                        <button
                            onClick={handleNewClient}
                            className="h-11 flex-1 sm:flex-none shrink-0 cursor-pointer rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 active:scale-95 transition-all"
                        >
                            + Nuevo Cliente
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                        Mostrando {filteredCustomers.length === 0 ? 0 : startIndex + 1} a {Math.min(startIndex + itemsPerPage, filteredCustomers.length)} de {filteredCustomers.length} clientes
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
                rowKey={(customer) => customer.id}
                onRowClick={handleEditClient}
                empty={searchQuery ? "No hay clientes que coincidan con tu búsqueda." : "Todavía no hay clientes registrados."}
                cardFooter={(customer) => (
                    <div className="flex items-center gap-2 w-full">
                        {/* Botón compacto de WhatsApp (solo ícono, sin número) */}
                        {customer.phone && (
                            <a
                                href={waHref(customer.phone)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title={`WhatsApp: ${customer.phone}`}
                                aria-label={`Enviar WhatsApp a ${customer.name}`}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 active:scale-95 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-400 transition-all"
                            >
                                <MessageCircle size={19} />
                            </a>
                        )}

                        {/* Botón compartido de Tarjeta: izquierda ver tarjeta | derecha enviar por WhatsApp */}
                        {customer.publicToken ? (
                            <div className="flex h-11 flex-1 items-stretch overflow-hidden rounded-xl border border-brand-200 bg-brand-50/70 dark:border-brand-800/60 dark:bg-brand-950/25">
                                <a
                                    href={`/c/${customer.publicToken}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex flex-1 items-center justify-center gap-1.5 px-3 text-sm font-semibold text-brand-700 hover:bg-brand-100/70 active:bg-brand-100 dark:text-brand-300 dark:hover:bg-brand-900/40 transition-colors"
                                >
                                    <Gift size={15} />
                                    <span>Ver tarjeta</span>
                                </a>
                                <span className="w-px bg-brand-200 dark:bg-brand-800/60" />
                                <a
                                    href={buildCardWaHref(customer)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex flex-1 items-center justify-center gap-1.5 bg-emerald-50/80 px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 active:bg-emerald-200/70 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-900/40 transition-colors"
                                    title="Enviar tarjeta por WhatsApp"
                                >
                                    <Send size={14} />
                                    <span>Enviar</span>
                                </a>
                            </div>
                        ) : (
                            !customer.phone && (
                                <div className="flex h-11 flex-1 items-center justify-center rounded-xl border border-gray-100 bg-gray-50 text-xs text-gray-400 dark:border-white/5 dark:bg-white/3">
                                    Sin teléfono ni tarjeta
                                </div>
                            )
                        )}
                    </div>
                )}
            />

            {/* Modal */}
            {isModalOpen && (
                <Moddal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    onSave={handleSaveCustomer}
                    customerToEdit={customerToEdit}
                    employees={employees}
                    handleDeleteCustomer={handleDeleteCustomer}
                />
            )}

            <Modal
                size="md"
                isOpen={openDeleteCustomer} onClose={() => setOpenDeleteCustomer(false)}
            >
                <div className="flex flex-none items-center justify-between border-b border-gray-200 bg-white px-6 py-4 pr-14 dark:border-gray-800 dark:bg-gray-900">
                    <div>
                        <h5 className="text-xl font-bold text-gray-800 dark:text-white">
                            Eliminar cliente
                        </h5>
                        <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                            ¿Seguro que deseas eliminar a {customerToEdit?.name || "este cliente"}?
                        </p>
                    </div>
                </div>

                <div className="safe-area-pb border-t border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setOpenDeleteCustomer(false)}
                            className="flex-1 rounded-xl border border-gray-300 dark:border-gray-700 py-3 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={deleteCustomer}
                            className="flex-1 rounded-xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700"
                        >
                            Eliminar
                        </button>
                    </div>
                </div>
            </Modal>
        </>
    );
}
