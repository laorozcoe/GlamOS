/**
 * Selector de servicios: categorías arriba y servicios con +/- debajo.
 *
 * Vivía en `calendar/mobile/` pero no tiene nada de específico de móvil: lo
 * usan tanto BookingModal como la pantalla de venta rápida, en cualquier
 * tamaño. La carpeta hacía creer que existía un árbol paralelo para celular.
 */
import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, X } from 'lucide-react';
import Label from '@/components/form/Label';

export const ServiceSelector = ({
    services,
    servicesCategories,
    selectedCategory,
    setSelectedCategory,
    onAddService,
    onRemoveService,
    appointments,
    onClose,
    flashCategory
}: any) => {
    const [query, setQuery] = useState("");

    const getServiceCount = (serviceId: any) => {
        if (!appointments) return 0;
        return appointments.filter((a: any) => a.serviceId === serviceId).length;
    };

    const filteredServices = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (services || []).filter((s: any) => {
            const catMatch = !selectedCategory || s.categoryId === selectedCategory;
            const queryMatch = !q || (s.name || "").toLowerCase().includes(q);
            return catMatch && queryMatch;
        });
    }, [services, selectedCategory, query]);

    return (
        <div className="h-full flex flex-col relative">
            {/* --- BUSCADOR + CATEGORÍAS EN 1 FILA SCROLLABLE --- */}
            <div className="sticky top-0 bg-gray-100/95 dark:bg-gray-950/95 backdrop-blur-xs z-20 pb-3 space-y-2.5">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar servicio..."
                        className="h-10 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 pl-10 pr-9 text-sm text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden shadow-2xs"
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:text-gray-600"
                            aria-label="Limpiar búsqueda"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                        type="button"
                        className={`shrink-0 border px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                            !selectedCategory
                                ? 'bg-brand-500 border-brand-500 text-white shadow-xs'
                                : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}
                        onClick={() => setSelectedCategory("")}
                    >
                        Todos
                    </button>
                    {servicesCategories.map((cat: any) => (
                        <button
                            type="button"
                            key={cat.id}
                            className={`shrink-0 border px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                                selectedCategory === cat.id
                                    ? "bg-brand-500 border-brand-500 text-white shadow-xs"
                                    : "bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                            }`}
                            onClick={() => setSelectedCategory(cat.id)}
                        >
                            {cat.name}
                        </button>
                    ))}
                </div>
            </div>

            {/* --- GRID DE SERVICIOS --- */}
            <div className="flex-1 pb-6">
                {filteredServices.length === 0 ? (
                    <div className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                        No se encontraron servicios.
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 md:grid-cols-4 lg:grid-cols-5">
                        {filteredServices.map((ss: any) => {
                            const count = getServiceCount(ss.id);
                            const isSelected = count > 0;

                            return (
                                <div
                                    key={ss.id}
                                    className={`
                                        relative group flex flex-row items-center justify-between
                                        border rounded-2xl p-0 h-28 sm:h-32 overflow-hidden
                                        bg-white dark:bg-gray-900 shadow-xs
                                        transition-all duration-200 select-none
                                        ${flashCategory === ss.id ? 'ring-2 ring-brand-500 ' : ''}
                                        ${isSelected
                                            ? 'border-brand-500 shadow-md ring-1 ring-brand-500/20'
                                            : 'border-gray-200/90 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'}
                                    `}
                                >
                                    {/* --- IZQUIERDA: INFORMACIÓN (Click aquí selecciona/agrega) --- */}
                                    <div
                                        onClick={() => onAddService(ss)}
                                        className="flex-1 flex flex-col justify-center h-full p-3.5 pr-2 cursor-pointer"
                                    >
                                        <Label className={`text-sm font-bold leading-tight line-clamp-2 ${isSelected ? 'text-gray-900 dark:text-white' : 'text-gray-800 dark:text-gray-100'}`}>
                                            {ss.name}
                                        </Label>
                                        <Label className="text-xs text-brand-600 dark:text-brand-400 mt-1 font-bold">
                                            ${ss.price}
                                        </Label>
                                    </div>

                                    {/* --- DERECHA: CONTROLES ASIDE (Verticales y Grandes) --- */}
                                    {isSelected ? (
                                        <div className="h-full w-12 sm:w-14 bg-brand-500 text-white flex flex-col items-center justify-between py-2">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onAddService(ss);
                                                }}
                                                className="flex-1 w-full flex items-center justify-center hover:bg-brand-600 active:bg-brand-700 transition-colors"
                                                aria-label={`Agregar otro ${ss.name}`}
                                            >
                                                <Plus size={18} strokeWidth={3} />
                                            </button>

                                            <span className="text-sm font-bold tabular-nums py-0.5">
                                                {count}
                                            </span>

                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onRemoveService(ss.id);
                                                }}
                                                className="flex-1 w-full flex items-center justify-center hover:bg-brand-600 active:bg-brand-700 transition-colors"
                                                aria-label={`Quitar uno de ${ss.name}`}
                                            >
                                                <Minus size={18} strokeWidth={3} />
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => onAddService(ss)}
                                            className="h-full w-11 sm:w-12 flex items-center justify-center border-l border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-800 active:bg-gray-200 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                                            aria-label={`Agregar ${ss.name}`}
                                        >
                                            <Plus size={22} />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* --- BOTÓN FLOTANTE 'LISTO' --- */}
            {onClose && (
                <div className="fixed bottom-0 left-0 w-full p-4 bg-linear-to-t from-white via-white dark:from-gray-900 dark:via-gray-900 to-transparent z-30 pointer-events-none flex justify-center">
                    <button
                        type="button"
                        onClick={onClose}
                        className="pointer-events-auto w-full max-w-md py-4 bg-gray-900 dark:bg-brand-500 text-white text-sm font-bold rounded-2xl shadow-xl transform active:scale-95 transition-all flex items-center justify-center gap-3"
                    >
                        <span>Confirmar Servicios</span>
                        {appointments && appointments.length > 0 && (
                            <span className="bg-white text-gray-900 px-2 py-0.5 rounded-md text-xs font-bold">
                                {appointments.length}
                            </span>
                        )}
                    </button>
                </div>
            )}
        </div>
    );
};