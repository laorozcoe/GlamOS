"use client"
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/button/Button'; // Asumo que este es tu componente
import { getServicesCategoriesPrisma, getServicesPrisma, createServiceCategoryPrisma, updateServiceCategoryPrisma, deleteServiceCategoryPrisma, createServicePrisma, updateServicePrisma, deleteServicePrisma } from '@/lib/prisma';
import { useBusiness } from '@/context/BusinessContext';
import { Pencil, Clock, DollarSign, RefreshCw } from 'lucide-react'; // Agregué iconos útiles
import { toast } from 'react-toastify';
import Select from '@/components/form/Select';
import { Modal } from '@/components/ui/modal';
import Label from "@/components/form/Label"
import InputField from "@/components/form/input/InputField"
import TextArea from "@/components/form/input/TextArea"

export default function ServicesAdmin() {
    const [activeCategory, setActiveCategory] = useState(null); // Inicializar como null
    const [serviceCategories, setServiceCategories] = useState([]);
    const [services, setServices] = useState([]);
    const bussiness = useBusiness();

    // Estados para los Modales
    const [isCatModalOpen, setIsCatModalOpen] = useState(false);
    const [openDeleteCategory, setOpenDeleteCategory] = useState(false);
    const [openDeleteService, setOpenDeleteService] = useState(false);
    const [editingCategory, setEditingCategory] = useState(null);

    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
    const [editingService, setEditingService] = useState(null);
    const [customRetouchMode, setCustomRetouchMode] = useState(false);
    const [savingService, setSavingService] = useState(false);

    const RETOUCH_PRESETS = [
        { label: "No", days: null },
        { label: "15 días", days: 15 },
        { label: "21 días", days: 21 },
        { label: "30 días", days: 30 },
    ];

    const fetchServiceCategories = async () => {

        const data = await getServicesCategoriesPrisma(bussiness.id);
        const serviceCategoriesMap = data.map(item => ({
            ...item,
            value: item.id,
            label: item.name
        }));
        setServiceCategories(serviceCategoriesMap);

        // Seleccionar la primera categoría por defecto si existe
        if (serviceCategoriesMap.length > 0 && !activeCategory) {
            handleCategoryClick(serviceCategoriesMap[0]);
        }
    };
    useEffect(() => {

        fetchServiceCategories();
    }, [bussiness.id]);

    const handleCategoryClick = async (category) => {
        const servicesData = await getServicesPrisma(bussiness.id, category.id);
        setActiveCategory(category);
        setServices(servicesData);
    };

    // --- LÓGICA CATEGORÍAS ---
    const handleEditCategoryClick = (e, category) => {
        e.stopPropagation(); // IMPORTANTE: Evita que se seleccione la categoría al dar click en editar
        setEditingCategory({ ...category }); // Copia para editar
        setIsCatModalOpen(true);
    };

    const saveCategory = async () => {
        if (editingCategory.id) {
            await updateServiceCategoryPrisma(editingCategory.id, bussiness.id, editingCategory.name, editingCategory.order, editingCategory.active);
        } else {
            await createServiceCategoryPrisma(bussiness.id, editingCategory.name, editingCategory.order, editingCategory.active);
        }

        await fetchServiceCategories();
        setIsCatModalOpen(false);
    };

    const saveService = async () => {
        if (savingService) return;
        if (!editingService?.name?.trim()) {
            toast.error("El nombre del servicio es obligatorio.");
            return;
        }
        const categoryId = editingService.categoryId || activeCategory?.id;
        if (!categoryId) {
            toast.error("Selecciona una categoría.");
            return;
        }
        setSavingService(true);
        try {
            const retouchDays =
                editingService.retouchDays && Number(editingService.retouchDays) > 0
                    ? parseInt(String(editingService.retouchDays), 10)
                    : null;

            if (editingService.id) {
                await updateServicePrisma(
                    editingService.id,
                    bussiness.id,
                    categoryId,
                    editingService.name.trim(),
                    editingService.description,
                    editingService.descriptionTicket,
                    Number(editingService.duration) || 30,
                    Number(editingService.price) || 0,
                    retouchDays
                );
            } else {
                await createServicePrisma(
                    bussiness.id,
                    categoryId,
                    editingService.name.trim(),
                    editingService.description,
                    editingService.descriptionTicket,
                    Number(editingService.duration) || 30,
                    Number(editingService.price) || 0,
                    retouchDays
                );
            }
            if (activeCategory?.id) {
                const servicesData = await getServicesPrisma(bussiness.id, activeCategory.id);
                setServices(servicesData);
            }
            toast.success(editingService.id ? "Servicio actualizado" : "Servicio creado");
            setIsServiceModalOpen(false);
        } catch (err) {
            toast.error(err?.message || "No se pudo guardar el servicio.");
        } finally {
            setSavingService(false);
        }
    };

    // --- LÓGICA SERVICIOS ---
    const handleServiceClick = (service) => {
        const rd = service.retouchDays ?? null;
        setCustomRetouchMode(rd !== null && ![15, 21, 30].includes(rd));
        setEditingService({ ...service, retouchDays: rd }); // Copia para editar
        setIsServiceModalOpen(true);
    };

    const handleNewServiceClick = () => {
        setCustomRetouchMode(false);
        // Inicializa un servicio vacío basado en tu esquema
        setEditingService({
            name: '',
            price: 1,
            duration: 30,
            description: '',
            descriptionTicket: '',
            categoryId: activeCategory?.id || '',
            retouchDays: null,
        });
        setIsServiceModalOpen(true);
    }

    const handleNewCategoryClick = () => {
        setEditingCategory({
            name: '',
        });
        setIsCatModalOpen(true);
    }



    const deleteService = async () => {
        console.log("Eliminando servicio:", editingService);
        await deleteServicePrisma(editingService.id, bussiness.id);
        // Aquí iría tu llamada a la Server Action o API
        const servicesData = await getServicesPrisma(bussiness.id, activeCategory.id);
        setServices(servicesData);
        setEditingService(null);
        // setActiveCategory(null);
        setIsServiceModalOpen(false);
        setOpenDeleteService(false);

    };

    const deleteCategory = async () => {
        console.log("Eliminando categoría:", editingCategory);
        await deleteServiceCategoryPrisma(editingCategory.id, bussiness.id);
        // Aquí iría tu llamada a la Server Action o API
        fetchServiceCategories();
        setEditingCategory(null);
        setActiveCategory(null);
        setIsCatModalOpen(false);
        setOpenDeleteCategory(false);
    };

    return (
        <div>
            <PageBreadcrumb pageTitle="Servicios" />
            <div className="min-h-full rounded-2xl border border-gray-200 bg-white px-5 py-7 dark:border-gray-800 dark:bg-white/3 xl:px-10 xl:py-12">
                <div className="flex flex-wrap justify-center sm:justify-end gap-2 mb-5">
                    <Link
                        href="/retoques"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                    >
                        <RefreshCw size={15} />
                        Retoques WhatsApp
                    </Link>
                    <Button onClick={handleNewCategoryClick} variant="outline">Nueva Categoría</Button>
                    <Button onClick={handleNewServiceClick}>Nuevo Servicio</Button>
                </div>

                <div className="max-w-7xl mx-auto min-h-full flex flex-col">
                    <div className="flex flex-wrap flex-1 gap-6 overflow-hidden">

                        {/* SIDEBAR DE CATEGORÍAS */}
                        <div className="w-64  rounded-lg border border-gray-200 p-4 sm:flex flex-col h-full hidden">
                            <Label className="text-sm font-semibold uppercase tracking-wider mb-4">Categorías</Label>
                            <nav className="flex-1 flex flex-col gap-1 overflow-y-auto space-y-1">
                                {serviceCategories.map((category) => (
                                    // Usamos un div interactivo en lugar de Button anidado para evitar errores de HTML
                                    <div
                                        key={category.id}
                                        onClick={() => handleCategoryClick(category)}
                                        className={`
                                            group flex items-center justify-between px-4 py-2 text-sm font-medium rounded-md cursor-pointer transition-colors
                                            ${activeCategory?.id === category.id
                                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-200'
                                                : 'text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800'}
                                        `}
                                    >
                                        <span>{category.name}</span>

                                        {/* Botón Lápiz */}
                                        <button
                                            onClick={(e) => handleEditCategoryClick(e, category)}
                                            className="p-1.5 rounded-full text-gray-400 hover:text-blue-600 hover:bg-blue-100 transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                                            title="Editar categoría"
                                        >
                                            <Pencil size={18} />
                                        </button>
                                    </div>
                                ))}
                            </nav>
                        </div>

                        {/* MOBILE SELECT */}
                        <div className="contents sm:hidden">
                            <Label className="text-sm font-medium text-gray-700">Categorías</Label>
                            <Select
                                options={serviceCategories}
                                placeholder="Seleccionar..."
                                value={activeCategory?.id || ""}
                                onChange={(val) => {
                                    const category = serviceCategories.find((e) => String(e.id) === val);
                                    handleCategoryClick(category);
                                }}
                            />
                        </div>

                        {/* LISTA DE SERVICIOS */}
                        <div className="flex-1 rounded-lg border border-gray-200 p-6 overflow-y-auto relative bg-gray-50/50 dark:bg-gray-800/5">
                            {activeCategory && (
                                <>
                                    <div className="flex items-center justify-between mb-6">
                                        <Label className="text-xl font-bold text-gray-800">Servicios: {activeCategory.name}</Label>
                                        {/* Opción para editar la categoría activa desde el título */}
                                        <Button variant="outline" onClick={(e) => handleEditCategoryClick(e, activeCategory)} className="text-gray-400 hover:text-blue-600 sm:hidden cursor-pointer">
                                            <Pencil size={18} />
                                        </Button>
                                    </div>

                                    <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                                        {services.filter(service => service.categoryId === activeCategory.id).map(service => (
                                            <div
                                                key={service.id}
                                                onClick={() => handleServiceClick(service)}
                                                className="white p-4 rounded-xl shadow-sm border border-gray-200 hover:shadow-md hover:border-blue-300 transition-all cursor-pointer group"
                                            >
                                                <div className="flex justify-between items-start gap-2 mb-2">
                                                    <Label className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">
                                                        {service.name}
                                                    </Label>
                                                    {service.retouchDays > 0 && (
                                                        <span className="inline-flex items-center gap-1 shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                                                            <RefreshCw size={11} />
                                                            c/{service.retouchDays}d
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex justify-between items-center text-sm mt-4 pt-3 border-t border-gray-100">
                                                    <div className="flex items-center text-gray-900 font-bold">
                                                        <DollarSign size={18} className="mr-0.5 text-gray-400" />
                                                        <Label color="dark:text-brand-400">{service.price}</Label>
                                                    </div>
                                                    <div className="flex items-center  align-middle text-gray-500">
                                                        <Clock size={18} className="mr-1" />
                                                        <Label color="dark:text-brand-400">{service.duration} min</Label>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div >
            </div>

            <Modal
                isOpen={isCatModalOpen}
                onClose={() => { setIsCatModalOpen(false); setEditingCategory(null) }}
                title={editingCategory?.id ? "Editar Categoría" : "Nueva Categoría"}
                size="md"
            >

                <div className="w-full">
                    <div className="flex items-center justify-between border-b border-gray-200 px-5 pb-4 pr-16 pt-5 dark:border-gray-800 sm:px-6 sm:pb-5 sm:pr-20 sm:pt-6">
                        <Label className="font-semibold text-lg sm:text-xl">{editingCategory?.id ? "Editar Categoría" : "Nueva Categoría"}</Label>
                    </div>
                    <div className="p-5 space-y-4">
                        <div>
                            <Label className="block text-sm font-medium mb-1">Nombre</Label>
                            <InputField
                                type="text"
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                value={editingCategory?.name || ''}
                                onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                            />
                        </div>
                        <div className="flex justify-end pt-2 gap-5">
                            {editingCategory?.id && <Button onClick={deleteCategory} variant="outline">Eliminar</Button>}
                            <Button onClick={saveCategory}>Guardar Cambios</Button>
                        </div>
                    </div>
                </div>

            </Modal>
            <Modal
                isOpen={isServiceModalOpen}
                onClose={() => { setIsServiceModalOpen(false); setEditingService(null) }}
                title={editingService?.id ? "Editar Servicio" : "Nuevo Servicio"}
                size="md"
            >

                <div className="w-full">
                    <div className="p-5 space-y-4">
                        {/* Nombre */}
                        <div>
                            <Label className="block text-sm font-medium text-gray-700 mb-1">Nombre</Label>
                            <InputField
                                type="text"
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                value={editingService?.name || ''}
                                onChange={(e) => setEditingService({ ...editingService, name: e.target.value })}
                            />
                        </div>

                        <div>
                            <Label className="block text-sm font-medium text-gray-700 mb-1">Categorías</Label>
                            <Select
                                options={serviceCategories}
                                placeholder="Seleccionar..."
                                value={editingService?.categoryId || activeCategory?.id || ""}
                                onChange={(val) => setEditingService({ ...editingService, categoryId: val })}
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            {/* Precio */}
                            <div>
                                <Label className="block text-sm font-medium text-gray-700 mb-1">Precio</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-2 text-gray-500">$</span>
                                    <InputField
                                        type="number"
                                        className="w-full rounded-lg border border-gray-300 pl-7 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        value={editingService?.price || ""}
                                        onChange={(e) => setEditingService({ ...editingService, price: parseFloat(e.target.value) })}
                                    />
                                </div>
                            </div>
                            {/* Duración */}
                            <div>
                                <Label className="block text-sm font-medium text-gray-700 mb-1">Duración (min)</Label>
                                <InputField
                                    type="number"
                                    className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    value={editingService?.duration || ""}
                                    onChange={(e) => setEditingService({ ...editingService, duration: parseInt(e.target.value) })}
                                />
                            </div>
                        </div>

                        {/* Recordatorio de retoque */}
                        <div className="rounded-xl border border-gray-200 bg-white p-3.5 dark:border-gray-800 dark:bg-gray-900">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <Label className="block text-sm font-semibold text-gray-800 dark:text-white mb-0">
                                    Recordatorio de retoque
                                </Label>
                                <span className="text-[11px] text-gray-500 dark:text-gray-400">Opcional</span>
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2.5">
                                Si este servicio lleva mantenimiento (uñas, pestañas, tinte), elige cada cuántos días avisar por WhatsApp.
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {RETOUCH_PRESETS.map((preset) => {
                                    const active = !customRetouchMode && (editingService?.retouchDays ?? null) === preset.days;
                                    return (
                                        <button
                                            key={preset.label}
                                            type="button"
                                            onClick={() => {
                                                setCustomRetouchMode(false);
                                                setEditingService({ ...editingService, retouchDays: preset.days });
                                            }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                                active
                                                    ? "bg-emerald-600 text-white border-emerald-600"
                                                    : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700"
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCustomRetouchMode(true);
                                        if (!editingService?.retouchDays) {
                                            setEditingService({ ...editingService, retouchDays: 14 });
                                        }
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                        customRetouchMode
                                            ? "bg-emerald-600 text-white border-emerald-600"
                                            : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700"
                                    }`}
                                >
                                    Otro
                                </button>
                            </div>
                            {customRetouchMode && (
                                <div className="mt-2.5 flex items-center gap-2">
                                    <InputField
                                        type="number"
                                        min={1}
                                        max={365}
                                        placeholder="Ej. 25"
                                        value={editingService?.retouchDays || ""}
                                        onChange={(e) =>
                                            setEditingService({
                                                ...editingService,
                                                retouchDays: e.target.value ? parseInt(e.target.value, 10) : null,
                                            })
                                        }
                                    />
                                    <span className="text-xs text-gray-500 shrink-0">días después del servicio</span>
                                </div>
                            )}
                        </div>

                        {/* Descripción Ticket */}
                        <div>
                            <Label className="block text-sm font-medium text-gray-700 mb-1">Descripción Ticket (Max 15)</Label>
                            <InputField
                                type="text"
                                maxLength={15}
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                value={editingService?.descriptionTicket || ''}
                                onChange={(e) => setEditingService({ ...editingService, descriptionTicket: e.target.value })}
                            />
                        </div>
                        {/* Descripción */}
                        <div>
                            <Label className="block text-sm font-medium text-gray-700 mb-1">Descripción Completa</Label>
                            <TextArea
                                placeholder="(Opcional)"
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                rows={3}
                                value={editingService?.description || ''}
                                onChange={(e) => setEditingService({ ...editingService, description: e.target.value })}
                            />
                        </div>

                        <div className="flex justify-end pt-2 gap-3">
                            {editingService?.id && <Button onClick={() => setOpenDeleteService(true)} variant="outline">Eliminar</Button>}
                            <Button onClick={saveService} disabled={savingService}>
                                {savingService ? "Guardando..." : "Guardar Servicio"}
                            </Button>
                        </div>
                    </div>
                </div>
            </Modal>
            <Modal
                size="md"
                isOpen={openDeleteCategory} onClose={() => setOpenDeleteCategory(false)}
            >
                {/* HEADER */}
                <div className="flex-none px-6 py-4 border-b border-gray-200 dark:border-gray-800  dark:bg-gray-900 flex justify-between items-center">
                    <div>
                        <h5 className="text-xl font-bold text-gray-800 dark:text-white">
                            Eliminar
                        </h5>
                        <p className="text-sm text-gray-500 hidden sm:block">¿Estás seguro de eliminar?</p>
                    </div>
                </div>

                <div className="p-4 border-t border-gray-200 shadow-sm safe-area-pb">

                    <div className="flex gap-2">
                        <Button onClick={deleteCategory} className="flex-1 py-3 bg-brand-500 text-white rounded-xl text-sm font-bold hover:bg-brand-700">
                            Eliminar
                        </Button>

                    </div>
                </div>
            </Modal >
            <Modal
                size="md"
                isOpen={openDeleteService} onClose={() => setOpenDeleteService(false)}
            >
                {/* HEADER */}
                <div className="flex-none px-6 py-4 border-b border-gray-200 dark:border-gray-800  dark:bg-gray-900 flex justify-between items-center">
                    <div>
                        <h5 className="text-xl font-bold text-gray-800 dark:text-white">
                            Eliminar
                        </h5>
                        <p className="text-sm text-gray-500 hidden sm:block">¿Estás seguro de eliminar?</p>
                    </div>
                </div>

                <div className="p-4 border-t border-gray-200 shadow-sm safe-area-pb">

                    <div className="flex gap-2">
                        <button onClick={deleteService} className="flex-1 py-3 bg-brand-500 text-white rounded-xl text-sm font-bold hover:bg-brand-700">
                            Eliminar
                        </button>

                    </div>
                </div>
            </Modal >
        </div >
    );
}