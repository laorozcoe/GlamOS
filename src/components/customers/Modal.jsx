import React, { useState, useEffect } from 'react';
import { X, Save, User, Mail, Phone, FileText } from 'lucide-react';
import Button from '@/components/ui/button/Button'; // Tu componente de botón
import Select from '@/components/form/Select';
import { Modal } from '@/components/ui/modal';
import Label from "@/components/form/Label";
import InputField from "@/components/form/input/InputField"
import TextArea from "@/components/form/input/TextArea"

export default function CustomerModal({ isOpen, onClose, onSave, customerToEdit, employees, handleDeleteCustomer }) {
    const isEditing = Boolean(customerToEdit?.id);
    const [formData, setFormData] = useState(customerToEdit || {});

    useEffect(() => {
        setFormData(customerToEdit || {});
    }, [customerToEdit]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        // Devolvemos los datos al padre. Si editamos, mantenemos el ID.
        onSave({
            ...formData,
            id: isEditing ? customerToEdit.id : undefined
        });
    };

    return (
        <Modal
            isOpen={isOpen} onClose={onClose}
            size="md"
        >
            <div className="w-full">
                <div className="flex items-center justify-between border-b border-gray-200 px-5 pb-4 pr-16 pt-5 dark:border-gray-800 sm:px-6 sm:pb-5 sm:pr-20 sm:pt-6">
                    <Label className="font-semibold text-lg sm:text-xl">
                        {isEditing ? 'Editar Cliente' : 'Nuevo Cliente'}
                    </Label>
                </div>
                {/* --- BODY (FORMULARIO) --- */}
                <form onSubmit={handleSubmit} className="p-5 space-y-4">
                    {/* Nombre */}
                    <div className="space-y-1.5">
                        <Label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                            <User size={18} /> Nombre Completo
                        </Label>
                        <InputField
                            required
                            type="text"
                            name="name"
                            placeholder="Ej. María Pérez"
                            value={formData.name || ""}
                            onChange={handleChange} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Teléfono */}
                        <div className="space-y-1.5">
                            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                                <Phone size={18} /> Teléfono
                            </Label>
                            <InputField
                                type="tel"
                                inputMode="tel"
                                name="phone"
                                placeholder="Ej. 614 123 4567"
                                value={formData.phone || ""}
                                onChange={handleChange}
                            />
                        </div>

                        {/* Email */}
                        <div className="space-y-1.5">
                            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                                <Mail size={18} /> Correo Electrónico
                            </Label>
                            <InputField
                                type="email"
                                name="email"
                                placeholder="cliente@email.com"
                                value={formData.email || ""}
                                onChange={handleChange}
                            />
                        </div>
                    </div>
                    {/* Empleado */}
                    <div className="space-y-1.5">
                        <Label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                            <User size={18} /> Empleado Favorito
                        </Label>
                        <Select
                            name="employeeId"
                            placeholder="Selecciona un empleado"
                            value={formData.employeeId || ""}
                            onChange={(val) => {
                                setFormData({
                                    ...formData,
                                    employeeId: val
                                })
                            }}
                            options={employees.map(employee => ({
                                value: employee.id,
                                label: employee.user.name + ' ' + employee.user.lastName
                            }))}
                        />

                    </div>
                    {/* Notas */}
                    <div className="space-y-1.5">
                        <Label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                            <FileText size={18} /> Notas Internas
                        </Label>
                        <TextArea
                            name="notes"
                            rows={3}
                            placeholder="Preferencias, alergias, notas importantes..."
                            value={formData.notes || ""}
                            onChange={handleChange}
                            className="w-full px-4 py-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:ring-2 focus:ring-blue-500 outline-none transition-all resize-none"
                        />
                    </div>

                    {/* --- FOOTER (BOTONES) --- */}
                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800 mt-2">
                        {isEditing && (
                            <Button
                                type="button"
                                onClick={handleDeleteCustomer}
                                variant="outline"
                                className="flex items-center gap-2 border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                            >
                                Eliminar
                            </Button>
                        )}
                        <Button type="submit" className="flex items-center gap-2">
                            {isEditing ? 'Guardar Cambios' : 'Crear Cliente'}
                        </Button>
                    </div>

                </form>
            </div>
        </Modal>


        // // Overlay (Fondo oscuro)
        // <Modal isOpen={isOpen} onClose={onClose} className="">

        //     {/* Contenedor del Modal */}
        //     <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full overflow-hidden border border-gray-100 dark:border-gray-800 animate-in zoom-in-95 duration-200">

        //         {/* --- HEADER --- */}
        //         <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50">
        //             <h3 className="text-lg font-bold text-gray-800 dark:text-white">
        //                 {customerToEdit ? 'Editar Cliente' : 'Nuevo Cliente'}
        //             </h3>
        //             <button
        //                 onClick={onClose}
        //                 className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-gray-500"
        //             >
        //                 <X size={20} />
        //             </button>
        //         </div>

        //         
        //     </div>
        // </Modal>
    );
}